package com.citytwin.engine.model;

import com.citytwin.engine.enums.InfrastructureType;
import com.citytwin.engine.enums.OperationalStatus;

import java.util.Map;
import java.util.Random;

public class WaterFacility extends Infrastructure {
    private double reservoirLevel = 75; // percent full
    private final Random random = new Random();

    public WaterFacility(String id, String name) {
        super(id, name);
    }

    public double getReservoirLevel() { return reservoirLevel; }

    @Override
    public void tick() {
        double demand = 0.7 + (random.nextDouble() - 0.5) * 0.6;
        double inflow = getStatus() == OperationalStatus.OFFLINE
                ? 0.0
                : (reservoirLevel < 60 ? 1.0 : 0.6);   // pumps work harder when low

        reservoirLevel = Math.min(100, Math.max(0, reservoirLevel + inflow - demand));

        if (getStatus() != OperationalStatus.OFFLINE) {
            if (reservoirLevel < 20) {
                setStatus(OperationalStatus.DEGRADED);
            } else if (reservoirLevel >= 30 && getStatus() == OperationalStatus.DEGRADED) {
                setStatus(OperationalStatus.OPERATIONAL);
            }
        }
    }

    @Override
    public InfrastructureType getType() { return InfrastructureType.WATER_FACILITY; }

    @Override
    public Map<String, Object> describe() {
        Map<String, Object> m = super.describe();
        m.put("reservoirLevel", round1(reservoirLevel));
        return m;
    }
}