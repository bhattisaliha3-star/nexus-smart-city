package com.citytwin.engine;

import com.citytwin.engine.enums.IncidentStatus;
import com.citytwin.engine.enums.IncidentType;
import com.citytwin.engine.enums.OperationalStatus;
import com.citytwin.engine.exception.HospitalFullException;
import com.citytwin.engine.exception.InfrastructureNotFoundException;
import com.citytwin.engine.incident.AccidentIncident;
import com.citytwin.engine.incident.FireIncident;
import com.citytwin.engine.incident.Incident;
import com.citytwin.engine.incident.PowerOutageIncident;
import com.citytwin.engine.model.Hospital;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;

/**
 * Creates incidents and dispatches the nearest free ambulance.
 * Locking rule: this service's lock first, then the city lock (never the other way round).
 */
public class EmergencyService {
    private static final double AMBULANCE_SPEED = 4.0;   // world units per tick
    private static final int MAX_ACTIVE = 3;

    // places on the roads where incidents can happen {x, z}
    private static final double[][] SPOTS = {
            {-14, 0}, {-10, 0}, {-3, 0}, {3, 0}, {10, 0}, {14, 0},
            {-6, -11}, {-6, -7}, {-6, -3.5}, {-6, 3.5}, {-6, 7}, {-6, 11},
            {6, -11}, {6, -7}, {6, -3.5}, {6, 3.5}, {6, 7}, {6, 11}
    };

    private final CityManager city;
    private final List<Incident> incidents = new ArrayList<>();
    private final LinkedList<String> log = new LinkedList<>();
    private final Random random = new Random();
    private int clock = 0;
    private int nextId = 1;
    private int resolvedCount = 0;

    public EmergencyService(CityManager city) {
        this.city = city;
    }

    public synchronized Incident spawn(IncidentType type) throws InfrastructureNotFoundException {
        String id = "INC-" + nextId++;
        Incident inc = switch (type) {
            case ACCIDENT -> {
                double[] s = pickSpot();
                yield new AccidentIncident(id, s[0], s[1]);
            }
            case FIRE -> {
                double[] s = pickSpot();
                yield new FireIncident(id, s[0], s[1]);
            }
            case POWER_OUTAGE -> {
                for (Incident other : incidents) {
                    if (other.getType() == IncidentType.POWER_OUTAGE) {
                        throw new IllegalStateException("A power outage is already active");
                    }
                }
                yield new PowerOutageIncident(id);
            }
        };

        synchronized (city) {
            inc.onStart(city);
        }
        incidents.add(inc);
        addLog("New incident: " + type.getLabel());

        if (inc.requiresAmbulance()) {
            tryDispatch(inc);
        } else {
            inc.beginOnScene();
        }
        return inc;
    }

    public synchronized void tick() {
        clock++;

        if (incidents.size() < MAX_ACTIVE && random.nextDouble() < 0.03) {
            IncidentType type = random.nextBoolean() ? IncidentType.ACCIDENT : IncidentType.FIRE;
            try {
                spawn(type);
            } catch (InfrastructureNotFoundException e) {
                addLog("Could not create incident: " + e.getMessage());
            }
        }

        Iterator<Incident> it = incidents.iterator();
        while (it.hasNext()) {
            Incident inc = it.next();
            if (inc.getStatus() == IncidentStatus.REPORTED) {
                tryDispatch(inc);          // still waiting for a free ambulance
                continue;
            }
            IncidentStatus before = inc.getStatus();
            inc.tick();
            if (before == IncidentStatus.RESPONDING && inc.getStatus() == IncidentStatus.ON_SCENE) {
                addLog("Ambulance arrived: " + inc.getType().getLabel());
            }
            if (inc.getStatus() == IncidentStatus.RESOLVED) {
                finish(inc);
                it.remove();
            }
        }
    }

    private void tryDispatch(Incident inc) {
        synchronized (city) {
            Optional<Hospital> best = city.getAll(Hospital.class).stream()
                    .filter(h -> h.getStatus() != OperationalStatus.OFFLINE && h.getAvailableAmbulances() > 0)
                    .min(Comparator.comparingDouble(h -> distance(h, inc)));
            if (best.isEmpty()) return;

            Hospital hospital = best.get();
            if (!hospital.dispatchAmbulance()) return;

            List<List<Double>> route = buildRoute(hospital, inc);
            inc.dispatch(hospital.getId(), route, travelTicks(route));
            addLog(hospital.getName() + " sent an ambulance: " + inc.getType().getLabel());
        }
    }

    private void finish(Incident inc) {
        synchronized (city) {
            try {
                inc.onResolve(city);
            } catch (InfrastructureNotFoundException e) {
                addLog("Could not close incident: " + e.getMessage());
            }
            if (inc.getHospitalId() != null) {
                for (Hospital h : city.getAll(Hospital.class)) {
                    if (!h.getId().equals(inc.getHospitalId())) continue;
                    h.returnAmbulance();
                    try {
                        h.admitPatient();
                        addLog("Patient admitted to " + h.getName());
                    } catch (HospitalFullException e) {
                        h.recordTurnedAway();
                        addLog(h.getName() + " is full: patient turned away");
                    }
                }
            }
        }
        resolvedCount++;
        addLog("Resolved: " + inc.getType().getLabel());
    }

    private double[] pickSpot() {
        List<double[]> free = new ArrayList<>();
        for (double[] s : SPOTS) {
            boolean used = false;
            for (Incident i : incidents) {
                if (i.getX() == s[0] && i.getZ() == s[1]) used = true;
            }
            if (!used) free.add(s);
        }
        List<double[]> pool = free.isEmpty() ? Arrays.asList(SPOTS) : free;
        return pool.get(random.nextInt(pool.size()));
    }

    private double distance(Hospital h, Incident inc) {
        return Math.abs(h.getExitX() - inc.getX()) + Math.abs(h.getExitZ() - inc.getZ());
    }

    /** Roads only run along x or z, so the route is a few straight pieces. */
    private List<List<Double>> buildRoute(Hospital h, Incident inc) {
        double sx = h.getExitX();
        double sz = h.getExitZ();
        List<List<Double>> pts = new ArrayList<>();
        pts.add(List.of(sx, sz));
        if (inc.getX() == sx) {
            pts.add(List.of(sx, inc.getZ()));
        } else {
            pts.add(List.of(sx, 0.0));
            pts.add(List.of(inc.getX(), 0.0));
            if (inc.getZ() != 0) pts.add(List.of(inc.getX(), inc.getZ()));
        }
        return pts;
    }

    private int travelTicks(List<List<Double>> route) {
        double length = 0;
        for (int i = 1; i < route.size(); i++) {
            length += Math.abs(route.get(i).get(0) - route.get(i - 1).get(0))
                    + Math.abs(route.get(i).get(1) - route.get(i - 1).get(1));
        }
        return Math.max(2, (int) Math.ceil(length / AMBULANCE_SPEED));
    }

    private void addLog(String message) {
        log.addFirst("[t" + clock + "] " + message);
        while (log.size() > 8) log.removeLast();
    }

    public synchronized Map<String, Object> describe() {
        List<Map<String, Object>> active = new ArrayList<>();
        for (Incident i : incidents) active.add(i.describe());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("active", active);
        m.put("resolved", resolvedCount);
        m.put("log", new ArrayList<>(log));
        return m;
    }
}