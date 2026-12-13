# CampusGo campus map prototype

Live driver GPS was dropped. Delivery tracking in the order page remains an illustrative demo, and the interactive campus route planner is available at `campus-route-map.html`. It reads its approximate diagram coordinates from MySQL via `GET /api/campus-places` when the API is running; the browser uses a built-in list if MySQL is unavailable. The map does not use GPS coordinates, road routing, or an external map service.

For MySQL setup and the React-to-Node-to-MySQL connection steps, see [README-DATABASE.md](README-DATABASE.md).
