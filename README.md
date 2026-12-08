# City Twin (working title: none yet)

Smart city digital twin simulator. Java engine (backend) + React frontend.

## Windows setup (Phase 2)
1. Install JDK 21 (Temurin): https://adoptium.net  -> check with `java -version`
2. Install Maven: https://maven.apache.org/download.cgi (add `bin` to PATH) -> `mvn -v`
3. Install an IDE: IntelliJ IDEA Community or VS Code + "Extension Pack for Java"
4. Install Node.js LTS (for Phase 3): https://nodejs.org -> `node -v`

## Run the engine (console)
    cd backend
    mvn compile exec:java

## Run the frontend (Phase 3)
    cd frontend
    npm install
    npm run dev

## Rule
Nothing inside `backend/.../engine` may import Spring. The engine is plain Java.

## Milestone 1 checklist
- [ ] Infrastructure (abstract) - your design from the exercise
- [ ] SignalState.next()
- [ ] TrafficLight, Road
- [ ] TrafficSystem
- [ ] SimulationEngine runs 10 ticks
- [ ] Accident on a road changes congestion in console output
