package com.citytwin.engine.incident;

import com.citytwin.engine.enums.IncidentType;

public class FireIncident extends Incident {
    public FireIncident(String id, double x, double z) {
        super(id, IncidentType.FIRE, x, z);
    }

    @Override
    public boolean requiresAmbulance() { return true; }
}