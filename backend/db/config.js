import "dotenv/config";
import mysql from "mysql2/promise";

//  Shared MySQL connection pool.
export const db = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD ?? process.env.DB_PASS ?? "",
    database: process.env.DB_NAME,
});


// Tests and verifies the MySQL database connection.
export const checkDbConnection = async () => {
    try {
        const connection = await db.getConnection();
        console.log("MySQL database connected successfully.");
        connection.release();
        return true;
    } catch (error) {
        console.error("Database connection failed:", error.message);
        return false;
    }
};

/**
 * Executes a parameterized SQL query safely using prepared statements.
 */
export const safeExecute = async (sql, params = []) => {
    const [result] = await db.execute(sql, params);
    return result; 
};