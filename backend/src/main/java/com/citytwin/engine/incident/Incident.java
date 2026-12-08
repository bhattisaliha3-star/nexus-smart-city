package com.citytwin.engine.incident;

import com.citytwin.engine.CityManager;
import com.citytwin.engine.enums.IncidentStatus;
import com.citytwin.engine.enums.IncidentType;
import com.citytwin.engine.exception.InfrastructureNotFoundException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Something that goes wrong in the city. Subclasses decide how it affects the city. */
public abstract class Incident {
    private final String id;
    private final IncidentType type;
    private final double x;
    private final double z;
    private IncidentStatus status = IncidentStatus.REPORTED;
    private int sceneTicksLeft;
    private int travelTicksTotal = 1;
    private int travelTicksLeft = 0;
    private String hospitalId;
    private List<List<Double>> route = List.of();

    protected Incident(String id, IncidentType type, double x, double z) {
        this.id = id;
        this.type = type;
        this.x = x;
        this.z = z;
        this.sceneTicksLeft = type.getSceneTicks();
    }

    /** Does this kind of incident need an ambulance? */
    public abstract boolean requiresAmbulance();

    /** Hooks: subclasses override these when the incident changes the city. */
    public void onStart(CityManager city) throws InfrastructureNotFoundException { }
    public void onResolve(CityManager city) throws InfrastructureNotFoundException { }

    public void dispatch(String hospitalId, List<List<Double>> route, int travelTicks) {
        this.hospitalId = hospitalId;
        this.route = route;
        this.travelTicksTotal = travelTicks;
        this.travelTicksLeft = travelTicks;
        this.status = IncidentStatus.RESPONDING;
    }

    public void beginOnScene() {
        this.status = IncidentStatus.ON_SCENE;
    }

    /** The incident's own state machine: RESPONDING -> ON_SCENE -> RESOLVED. */
    public void tick() {
        switch (status) {
            case RESPONDING -> {
                travelTicksLeft--;
                if (travelTicksLeft <= 0) status = IncidentStatus.ON_SCENE;
            }
            case ON_SCENE -> {
                sceneTicksLeft--;
                if (sceneTicksLeft <= 0) status = IncidentStatus.RESOLVED;
            }
            default -> { }
        }
    }

    /** 0.0 = ambulance still at hospital, 1.0 = arrived. */
    public double getProgress() {
        return switch (status) {
            case REPORTED -> 0.0;
            case RESPONDING -> 1.0 - (double) travelTicksLeft / travelTicksTotal;
            default -> 1.0;
        };
    }

    public String getId() { return id; }
    public IncidentType getType() { return type; }
    public double getX() { return x; }
    public double getZ() { return z; }
    public IncidentStatus getStatus() { return status; }
    public String getHospitalId() { return hospitalId; }

    public Map<String, Object> describe() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("type", type);
        m.put("label", type.getLabel());
        m.put("status", status);
        m.put("x", x);
        m.put("z", z);
        m.put("hospitalId", hospitalId);
        m.put("route", route);
        m.put("progress", Math.round(getProgress() * 100) / 100.0);
        return m;
    }
}