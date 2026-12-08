package com.citytwin.engine.incident;

import com.citytwin.engine.enums.IncidentType;

public class AccidentIncident extends Incident {
    public AccidentIncident(String id, double x, double z) {
        super(id, IncidentType.ACCIDENT, x, z);
    }

    @Override
    public boolean requiresAmbulance() { return true; }
}