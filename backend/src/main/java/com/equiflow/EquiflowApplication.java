package com.equiflow;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class EquiflowApplication {
    public static void main(String[] args) {
        SpringApplication.run(EquiflowApplication.class, args);
    }
}
