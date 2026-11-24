import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Same gold pin as LocationMap.jsx, just draggable — mirrors the exact pattern
// Business OS already uses for its own location-coordinates picker
// (admin/src/components/forms/LocationMapPicker.jsx).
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

// Flies to a new point (e.g. after picking a suggestion or granting geolocation)
// without remounting the whole map, so a manual drag right after isn't jarred.
function FlyTo({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.flyTo(position, Math.max(map.getZoom(), 15));
  }, [position, map]);
  return null;
}

const DeliveryPinPicker = ({ point, onChange, height = 180 }) => {
  const position = [point.lat, point.lng];

  return (
    <MapContainer
      center={position}
      zoom={15}
      scrollWheelZoom={false}
      style={{ height, width: '100%', borderRadius: '12px' }}
    >
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
      <InvalidateSizeOnMount />
      <FlyTo position={position} />
      <Marker
        position={position}
        icon={goldPin}
        draggable
        eventHandlers={{
          dragend: (e) => {
            const { lat, lng } = e.target.getLatLng();
            onChange({ lat, lng });
          },
        }}
      />
    </MapContainer>
  );
};

export default DeliveryPinPicker;
