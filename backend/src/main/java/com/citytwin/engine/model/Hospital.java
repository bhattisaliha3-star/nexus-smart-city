package com.citytwin.engine.model;

import com.citytwin.engine.enums.InfrastructureType;
import com.citytwin.engine.enums.OperationalStatus;
import com.citytwin.engine.exception.HospitalFullException;

import java.util.Map;
import java.util.Random;

public class Hospital extends Infrastructure {
    private final int totalBeds;
    private final int totalAmbulances;
    private final double exitX = 6;     // where ambulances join the road (avenue x = 6)
    private final double exitZ = 6.5;
    private int occupiedBeds = 18;
    private int ambulancesOut = 0;
    private int patientsTurnedAway = 0;
    private final Random random = new Random();

    public Hospital(String id, String name, int totalBeds, int totalAmbulances) {
        super(id, name);
        if (totalBeds <= 0 || totalAmbulances < 0) throw new IllegalArgumentException("invalid hospital size");
        this.totalBeds = totalBeds;
        this.totalAmbulances = totalAmbulances;
    }

    public void admitPatient() throws HospitalFullException {
        if (occupiedBeds >= totalBeds) throw new HospitalFullException(getName());
        occupiedBeds++;
    }

    public void dischargePatient() {
        if (occupiedBeds > 0) occupiedBeds--;
    }

    /** Returns false if no ambulance can go out. Used by EmergencyService. */
    public boolean dispatchAmbulance() {
        if (getStatus() == OperationalStatus.OFFLINE || ambulancesOut >= totalAmbulances) return false;
        ambulancesOut++;
        return true;
    }

    public void returnAmbulance() {
        if (ambulancesOut > 0) ambulancesOut--;
    }

    public void recordTurnedAway() { patientsTurnedAway++; }

    public int getAvailableAmbulances() { return totalAmbulances - ambulancesOut; }

    public double getExitX() { return exitX; }
    public double getExitZ() { return exitZ; }

    @Override
    public void tick() {
        if (getStatus() == OperationalStatus.OFFLINE) return;

        if (random.nextDouble() < 0.45) {
            try {
                admitPatient();
            } catch (HospitalFullException e) {
                patientsTurnedAway++;
            }
        }
        // the fuller the hospital, the more patients get discharged
        if (random.nextDouble() < 0.5 * occupiedBeds / totalBeds) dischargePatient();

        double occupancy = (double) occupiedBeds / totalBeds;
        if (occupancy >= 0.95) {
            setStatus(OperationalStatus.DEGRADED);
        } else if (occupancy < 0.85 && getStatus() == OperationalStatus.DEGRADED) {
            setStatus(OperationalStatus.OPERATIONAL);
        }
    }

    @Override
    public InfrastructureType getType() { return InfrastructureType.HOSPITAL; }

    @Override
    public Map<String, Object> describe() {
        Map<String, Object> m = super.describe();
        m.put("totalBeds", totalBeds);
        m.put("occupiedBeds", occupiedBeds);
        m.put("totalAmbulances", totalAmbulances);
        m.put("availableAmbulances", getAvailableAmbulances());
        m.put("patientsTurnedAway", patientsTurnedAway);
        return m;
    }
}