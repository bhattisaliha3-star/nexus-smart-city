package com.citytwin.engine.model;

import com.citytwin.engine.enums.InfrastructureType;
import com.citytwin.engine.enums.OperationalStatus;
import com.citytwin.engine.enums.SignalState;

import java.util.Map;

public class TrafficLight extends Infrastructure {
    private SignalState signal = SignalState.RED;
    private int ticksInState = 0;

    public TrafficLight(String id, String name) {
        super(id, name);
    }

    public SignalState getSignal() { return signal; }

    public void setSignal(SignalState signal) {
        this.signal = signal;
        this.ticksInState = 0;
    }

    @Override
    public void tick() {
        if (getStatus() == OperationalStatus.OFFLINE) return;
        ticksInState++;
        if (ticksInState >= duration(signal)) {
            signal = signal.next();
            ticksInState = 0;
        }
    }

    private int duration(SignalState s) {
        return switch (s) {
            case RED -> 3;
            case GREEN -> 3;
            case YELLOW -> 1;
        };
    }

    @Override
    public InfrastructureType getType() {
        return InfrastructureType.TRAFFIC_LIGHT;
    }

    @Override
    public Map<String, Object> describe() {
        Map<String, Object> m = super.describe();
        m.put("signal", signal);
        return m;
    }

    @Override
    public String getStatusReport() {
        return super.getStatusReport() + " | signal: " + signal;
    }
}