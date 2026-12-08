package com.citytwin.engine.incident;

import com.citytwin.engine.CityManager;
import com.citytwin.engine.enums.IncidentType;
import com.citytwin.engine.enums.OperationalStatus;
import com.citytwin.engine.exception.InfrastructureNotFoundException;

public class PowerOutageIncident extends Incident {
    private static final String STATION_ID = "PWR-1";

    public PowerOutageIncident(String id) {
        super(id, IncidentType.POWER_OUTAGE, 11.5, -6.5);   // position of the power station block
    }

    @Override
    public boolean requiresAmbulance() { return false; }

    @Override
    public void onStart(CityManager city) throws InfrastructureNotFoundException {
        city.get(STATION_ID).setStatus(OperationalStatus.OFFLINE);
    }

    @Override
    public void onResolve(CityManager city) throws InfrastructureNotFoundException {
        city.get(STATION_ID).setStatus(OperationalStatus.OPERATIONAL);
    }
}