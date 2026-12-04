import "dotenv/config";
import express from "express";
import cors from "cors";
import { checkDbConnection } from "./db/config.js";
import mainRouter from "./src/api/routes.js";
import { errorHandler } from "../backend/src/middleware/errorHandler.js"

const PORT = process.env.PORT || 4000; 

// Initialize the Express application instance
const app = express(); 

// Global Middleware
app.use(cors()); // Enable Cross-Origin Resource Sharing for frontend clients
app.use(express.json()); // Parse incoming JSON request bodies (populates req.body)
app.use(express.urlencoded({ extended: true })); // Parse URL-encoded form data

// server health checker
app.get("/checker", (req, res) => {
    console.log("Server health check requested");
    res.status(200).send("Server health is good");
});

// Mount the main API router gateway
app.use("/api", mainRouter);
app.use(errorHandler)

app.listen(PORT, async (err) => {
    if (err) {
        console.error("Failed to start the server:", err.message);
        return;
    }
    console.log(`Server running on port http://localhost:${PORT}`);

    // Verify that the MySQL database is reachable
    await checkDbConnection();
})