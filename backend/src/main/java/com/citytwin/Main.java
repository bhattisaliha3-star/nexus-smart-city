package com.citytwin;

import com.citytwin.api.ApiServer;
import com.citytwin.engine.CityManager;
import com.citytwin.engine.EmergencyService;
import com.citytwin.engine.SimulationEngine;
import com.citytwin.engine.enums.SignalState;
import com.citytwin.engine.model.Hospital;
import com.citytwin.engine.model.PowerStation;
import com.citytwin.engine.model.TrafficLight;
import com.citytwin.engine.model.WaterFacility;

import java.io.IOException;

public class Main {
    public static void main(String[] args) throws IOException {
        CityManager city = new CityManager();

        city.register(new TrafficLight("L1", "Main St & 1st Ave"));
        TrafficLight l2 = new TrafficLight("L2", "Main St & 2nd Ave");
        l2.setSignal(SignalState.GREEN);
        city.register(l2);

        city.register(new Hospital("HOS-1", "City General Hospital", 40, 3));
        city.register(new PowerStation("PWR-1", "Central Power Station", 430));
        city.register(new WaterFacility("WTR-1", "Water Treatment Facility"));

        EmergencyService emergency = new EmergencyService(city);
        SimulationEngine engine = new SimulationEngine(city, emergency);
        engine.start();

        new ApiServer(city, emergency, engine, 8080).start();
        System.out.println("Engine running. Open http://localhost:8080/api/state");
    }
}