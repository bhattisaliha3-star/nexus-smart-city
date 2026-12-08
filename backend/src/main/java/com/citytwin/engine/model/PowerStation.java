package com.citytwin.engine.model;

import com.citytwin.engine.enums.InfrastructureType;
import com.citytwin.engine.enums.OperationalStatus;

import java.util.Map;
import java.util.Random;

public class PowerStation extends Infrastructure {
    private static final double BASE_LOAD_MW = 380;

    private final double capacityMw;
    private double loadMw = BASE_LOAD_MW;
    private final Random random = new Random();

    public PowerStation(String id, String name, double capacityMw) {
        super(id, name);
        if (capacityMw <= 0) throw new IllegalArgumentException("capacity must be positive");
        this.capacityMw = capacityMw;
    }

    public double getCapacityMw() { return capacityMw; }
    public double getLoadMw() { return loadMw; }

    @Override
    public void tick() {
        if (getStatus() == OperationalStatus.OFFLINE) {
            loadMw = 0;
            return;
        }
        // demand drifts randomly but is pulled back toward the base load
        loadMw += (BASE_LOAD_MW - loadMw) * 0.1 + (random.nextDouble() - 0.5) * 40;
        loadMw = Math.max(0, loadMw);

        if (loadMw > capacityMw) {
            setStatus(OperationalStatus.DEGRADED);
        } else if (loadMw < capacityMw * 0.95 && getStatus() == OperationalStatus.DEGRADED) {
            setStatus(OperationalStatus.OPERATIONAL);
        }
    }

    @Override
    public InfrastructureType getType() { return InfrastructureType.POWER_STATION; }

    @Override
    public Map<String, Object> describe() {
        Map<String, Object> m = super.describe();
        m.put("capacityMw", round1(capacityMw));
        m.put("loadMw", round1(loadMw));
        m.put("loadPercent", round1(loadMw / capacityMw * 100));
        return m;
    }
}