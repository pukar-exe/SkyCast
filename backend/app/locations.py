# Approximate city-center coordinates for offline demonstrations / ingestion presets.
# Use these coordinates consistently when requesting the corresponding stored dataset.
PLACES = [
    ("Kathmandu", "Nepal", 27.7172, 85.3240, "Asia/Kathmandu"),
    ("Pokhara", "Nepal", 28.2096, 83.9856, "Asia/Kathmandu"),
    ("Lalitpur", "Nepal", 27.6667, 85.3167, "Asia/Kathmandu"),
    ("Biratnagar", "Nepal", 26.4525, 87.2718, "Asia/Kathmandu"),
    ("Bharatpur", "Nepal", 27.6833, 84.4333, "Asia/Kathmandu"),
    ("Dharan", "Nepal", 26.8144, 87.2836, "Asia/Kathmandu"),
    ("Butwal", "Nepal", 27.7000, 83.4500, "Asia/Kathmandu"),
    ("Nepalgunj", "Nepal", 28.0500, 81.6167, "Asia/Kathmandu"),
    ("Janakpur", "Nepal", 26.7288, 85.9240, "Asia/Kathmandu"),
    ("Dhangadhi", "Nepal", 28.6833, 80.6000, "Asia/Kathmandu"),
    ("Itahari", "Nepal", 26.6667, 87.2833, "Asia/Kathmandu"),
    ("London", "United Kingdom", 51.5072, -0.1276, "Europe/London"),
    ("Tokyo", "Japan", 35.6762, 139.6503, "Asia/Tokyo"),
    ("New York", "United States", 40.7128, -74.0060, "America/New_York"),
]

def location_dict(p):
    name, country, lat, lon, timezone = p
    return {"name": name, "country": country, "latitude": lat, "longitude": lon, "timezone": timezone}

def coord_key(lat, lon):
    return f"{round(lat, 4):.4f}_{round(lon, 4):.4f}"

def find_place(lat, lon):
    key = coord_key(lat, lon)
    return next((p for p in PLACES if coord_key(p[2], p[3]) == key), None)
