import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const goldPin = L.divIcon({
  html: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="#C9A227" stroke="#1f1f1f" stroke-width="1"><path d="M12 22s8-6.6 8-12a8 8 0 1 0-16 0c0 5.4 8 12 8 12Z"/><circle cx="12" cy="10" r="3" fill="#fff" stroke="none"/></svg>',
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  className: '',
});

function InvalidateSizeOnMount() {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 250);
    return () => clearTimeout(t);
  }, [map]);
  return null;
}

const MapView = ({ coords, height }) => (
  <MapContainer
    center={[coords.lat, coords.lng]}
    zoom={16}
    scrollWheelZoom={false}
    style={{ height, width: '100%', borderRadius: '0.75rem', border: '1px solid rgba(0,0,0,0.1)' }}
  >
    <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
    <Marker position={[coords.lat, coords.lng]} icon={goldPin} draggable={false} />
    <InvalidateSizeOnMount />
  </MapContainer>
);

const LocationMap = ({ coordinates, address, height = 200 }) => {
  const [resolved, setResolved] = useState(coordinates ?? null);

  useEffect(() => {
    if (coordinates) { setResolved(coordinates); return; }
    if (!address) return;
    fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`,
      { headers: { 'Accept-Language': 'en', 'User-Agent': 'LocalsChoice/1.0' } }
    )
      .then(r => r.json())
      .then(data => {
        if (data[0]) setResolved({ lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) });
      })
      .catch(() => {});
  }, [coordinates, address]);

  if (!resolved) {
    return (
      <div style={{ height, width: '100%', borderRadius: '0.75rem', border: '1px solid rgba(0,0,0,0.1)', background: '#f5f5f5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: '#999', fontSize: 14 }}>Loading map…</span>
      </div>
    );
  }

  return <MapView coords={resolved} height={height} />;
};

export default LocationMap;
