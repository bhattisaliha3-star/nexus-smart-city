package com.citytwin.engine.exception;

/** Checked exception: thrown when a hospital has no free bed. */
public class HospitalFullException extends Exception {
    public HospitalFullException(String hospitalName) {
        super(hospitalName + " has no free beds");
    }
}