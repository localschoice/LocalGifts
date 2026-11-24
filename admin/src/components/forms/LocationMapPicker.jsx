"use client";

/** Admin location pin: one draggable gold pin; flies to a new position when the value changes. Google Maps (19 Nov 2026). */
import GoogleMapView from "@/components/admin/GoogleMapView";

export default function LocationMapPicker({ value, onChange }) {
  return (
    <GoogleMapView
      center={{ lat: value.lat, lng: value.lng }}
      zoom={16}
      recenterKey={`${value.lat},${value.lng}`}
      markers={[{ id: "pin", lat: value.lat, lng: value.lng, style: "gold", draggable: true }]}
      onMarkerDragEnd={(_id, lat, lng) => onChange({ lat, lng })}
      className="relative z-0 h-64 rounded-md border border-border"
      testId="location-map-picker"
    />
  );
}
