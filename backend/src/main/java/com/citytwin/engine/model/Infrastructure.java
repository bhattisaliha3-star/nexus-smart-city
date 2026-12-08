package com.citytwin.engine.model;

import com.citytwin.engine.enums.InfrastructureType;
import com.citytwin.engine.enums.OperationalStatus;

import java.util.LinkedHashMap;
import java.util.Map;

public abstract class Infrastructure implements Simulatable, Monitorable {
    private final String id;
    private final String name;
    private OperationalStatus status;

    public Infrastructure(String id, String name) {
        this.id = id;
        this.name = name;
        this.status = OperationalStatus.OPERATIONAL;
    }

    public String getId() { return id; }
    public String getName() { return name; }
    public OperationalStatus getStatus() { return status; }
    public void setStatus(OperationalStatus status) { this.status = status; }

    /** Every subclass must say what kind of object it is. */
    public abstract InfrastructureType getType();

    /** Common fields. Subclasses call super.describe() and add their own. */
    public Map<String, Object> describe() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("type", getType());
        m.put("name", name);
        m.put("status", status);
        return m;
    }

    protected static double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    @Override
    public String getStatusReport() {
        return name + " (" + id + ") - " + status;
    }
}