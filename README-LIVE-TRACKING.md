# CampusGo live GPS demo

The driver opens `gps-tracking.html` on a phone, grants browser location permission, and shares GPS updates. The customer's React order page polls the Node.js API and plots the actual coordinates on a local coordinate grid. No Google Maps API or Leaflet is used. The database schema and DBMS viva notes are in [README-DATABASE.md](README-DATABASE.md).

## Start the app

1. Start MySQL Server and open MySQL Workbench.
2. Run the complete `database/live-tracking.sql` script. If you previously created the GPS-only version and need to migrate its text order key, see the migration note in `README-DATABASE.md`.
3. Create the app account in Workbench and set a password you choose:

```sql
CREATE USER IF NOT EXISTS 'campusgo_app'@'127.0.0.1' IDENTIFIED BY 'choose-a-password';
GRANT SELECT, INSERT, UPDATE, DELETE ON campusgo.* TO 'campusgo_app'@'127.0.0.1';
```

4. Copy `.env.example` to `.env`; edit `DB_PASSWORD` to the account password and choose a private `TRACKING_ACCESS_CODE`. `.env` is ignored by Git.
5. In PowerShell at the project folder, run:

```powershell
npm install
npm run start
```

6. Open `http://localhost:4173/api/health`. Success reports `"database":"connected"` and `"schema":"ready"`. Open `http://localhost:4173/home.html` for the app.

## Demonstrate phone GPS

Phone GPS requires HTTPS (unless the page is opened on that same phone as localhost). For a demo, run an HTTPS tunnel to laptop port `4173` and open that HTTPS URL on both devices. Leave Node, MySQL, and the tunnel running. Never expose MySQL port 3306 to the internet.

1. On the laptop, sign in, open an order's tracking page, enter the demo code under **GPS demo code**, and select **Connect GPS**.
2. Choose **Open live GPS**, then **Copy driver link**. Open it on the phone through the HTTPS URL.
3. Enter the same code on the phone, select **Start sharing**, and allow location access.
4. The laptop polls for coordinates every three seconds. The phone sends current coordinates and a heartbeat to Node, which stores the latest GPS fix in MySQL.
5. Choose **Stop sharing** when finished.

## Viva notes

- `navigator.geolocation.watchPosition()` reads the driver's browser location after permission.
- The driver page sends latitude, longitude, accuracy, speed and heading to Node with an HTTP POST.
- The server validates coordinate ranges and uses a parameterized MySQL upsert for the current location row.
- The customer's React page polls the API every three seconds and redraws its coordinate grid.
- The demo grid uses latitude and longitude relative to the first fix. It is not a road map; ETA and delivery stages remain simulated.
- The driver page must remain open. Mobile browsers can pause GPS in the background, and the customer's screen marks old coordinates stale.
- The shared demo code is not real per-order user authorization. The app's sign-in is also a frontend demo; see the limitations in `README-DATABASE.md`.
