"use client";

import { useCallback, useState } from "react";
import { GoogleMap } from "@react-google-maps/api";
import { Map as MapViewIcon, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isOnlineAt } from "@/lib/lastSeen";
import { useRiderLiveMap } from "@/hooks/useRiderLive";
import RiderMapPin from "@/components/RiderMapPin";

interface RiderLocation {
  id: string;
  username: string;
  last_lat: number | null;
  last_lng: number | null;
  last_seen: string | null;
}

/**
 * แผนที่ติดตามพิกัดไรเดอร์ (Live) — ใช้ร่วมกันทั้งหน้าบอร์ดและหน้าไรเดอร์
 * ดึงจาก DB ครั้งเดียวตอนเปิด แล้วอัปเดตสดผ่าน Realtime Broadcast
 */
export default function RiderLiveMapModal({
  isLoaded,
  center,
  now,
  onClose,
  shopLocation,
  currentUserId,
}: {
  isLoaded: boolean;
  center: { lat: number; lng: number };
  now: number;
  onClose: () => void;
  /** แสดงหมุดร้าน (หน้าไรเดอร์) */
  shopLocation?: { lat: number; lng: number };
  /** ไฮไลต์หมุดของตัวเอง (หน้าไรเดอร์) */
  currentUserId?: string;
}) {
  const [riders, setRiders] = useState<RiderLocation[]>([]);
  const [selected, setSelected] = useState<RiderLocation | null>(null);

  const fetchRiders = useCallback(async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, username, last_lat, last_lng, last_seen")
      .not("last_lat", "is", null)
      .neq("role", "kitchen");
    if (error) console.error(error);
    if (data) setRiders(data as RiderLocation[]);
  }, []);

  useRiderLiveMap({ active: true, riders, refetch: fetchRiders, setRiders, setSelected });

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 animate-in fade-in duration-200 backdrop-blur-sm z-50">
      <div className="bg-white rounded-4xl shadow-2xl w-full max-w-4xl overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 border border-slate-100 flex flex-col h-5/6 relative">
        <div className="flex justify-between items-center p-5 border-b border-slate-100 bg-white sticky top-0 z-10 shrink-0">
          <h3 className="text-xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            <MapViewIcon className="text-indigo-600" size={24} /> ติดตามพิกัดไรเดอร์ (Live)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-red-500 hover:bg-red-50 p-2 rounded-xl transition-all cursor-pointer active:scale-90 duration-300"
          >
            <X size={20} strokeWidth={2.5} />
          </button>
        </div>

        <div className="flex-1 bg-slate-100 relative">
          {isLoaded ? (
            <GoogleMap
              mapContainerStyle={{ width: "100%", height: "100%" }}
              center={center}
              zoom={13}
              options={{ disableDefaultUI: true, zoomControl: true, mapTypeId: "satellite", clickableIcons: false }}
              onClick={() => setSelected(null)}
            >
              {shopLocation && (
                <RiderMapPin
                  lat={shopLocation.lat}
                  lng={shopLocation.lng}
                  name="ร้านที่ประจำอยู่"
                  lastSeen={null}
                  now={now}
                  isShop
                />
              )}
              {riders.map((rider) =>
                rider.last_lat && rider.last_lng ? (
                  <RiderMapPin
                    key={rider.id}
                    lat={rider.last_lat}
                    lng={rider.last_lng}
                    name={rider.username}
                    lastSeen={rider.last_seen}
                    now={now}
                    isMe={currentUserId ? rider.id === currentUserId : undefined}
                    selected={selected?.id === rider.id}
                    onClick={() => setSelected((prev) => (prev?.id === rider.id ? null : rider))}
                  />
                ) : null,
              )}
            </GoogleMap>
          ) : (
            <div className="w-full h-full flex items-center justify-center animate-pulse text-slate-400 font-bold">
              กำลังโหลดแผนที่...
            </div>
          )}
        </div>
        <div className="p-4 bg-white shrink-0 border-t border-slate-100 flex gap-2 overflow-x-auto thin-scrollbar">
          <div className="px-3 py-1.5 bg-emerald-50 text-emerald-700 text-sm font-bold rounded-lg border border-emerald-100 shrink-0 flex items-center gap-1.5">
            <div className="w-3 h-3 bg-emerald-500 rounded-full shadow-inner animate-pulse"></div>
            ออนไลน์ ({riders.filter((r) => isOnlineAt(r.last_seen, now)).length})
          </div>
          <div className="px-3 py-1.5 bg-slate-50 text-slate-500 text-sm font-bold rounded-lg border border-slate-200 shrink-0 flex items-center gap-1.5">
            <div className="w-3 h-3 bg-slate-400 rounded-full shadow-inner"></div>
            ออฟไลน์ ({riders.filter((r) => r.last_lat && r.last_lng && !isOnlineAt(r.last_seen, now)).length})
          </div>
          <span className="text-sm text-slate-400 my-auto ml-auto pl-4 whitespace-nowrap">
            แตะหมุดเพื่อดูวันเวลาออนไลน์ล่าสุด · พิกัดอัปเดตสด
          </span>
        </div>
      </div>
    </div>
  );
}
