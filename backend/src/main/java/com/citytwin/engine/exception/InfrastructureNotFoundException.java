package com.citytwin.engine.exception;

/** Checked exception: thrown when an id does not match any infrastructure. */
public class InfrastructureNotFoundException extends Exception {
    public InfrastructureNotFoundException(String id) {
        super("No infrastructure with id: " + id);
    }
}
