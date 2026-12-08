package com.citytwin.engine.enums;

public enum IncidentType {
    ACCIDENT("Traffic accident", 8),
    FIRE("Building fire", 12),
    POWER_OUTAGE("Power outage", 15);

    private final String label;
    private final int sceneTicks;   // how long the incident lasts once responders are on scene

    IncidentType(String label, int sceneTicks) {
        this.label = label;
        this.sceneTicks = sceneTicks;
    }

    public String getLabel() { return label; }
    public int getSceneTicks() { return sceneTicks; }
}