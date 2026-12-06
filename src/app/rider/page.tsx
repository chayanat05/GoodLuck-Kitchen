// rider/page
"use client";
import { useState, useEffect, useRef, useMemo, useCallback, type ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import {
  MapPin,
  CheckCircle2,
  Clock,
  Map as MapIcon,
  X,
  History,
  ClipboardList,
  Zap,
  AlertTriangle,
  Menu,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  ChefHat,
  MapPinned,
  Eye,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Store,
  Lock, 
  Link as LinkIcon,
  Calendar,
  RefreshCw,
  Camera,
  Search,
  Navigation,
  CupSoda,
} from "lucide-react";
import { Order } from "../../components/OrderCard";
import { User as SupabaseUser, RealtimeChannel } from "@supabase/supabase-js";
import DashboardView from "./DashboardView";
import Image from "next/image";
import { mediaUrl } from "@/lib/media";
import Link from "next/link";
import { useJsApiLoader } from "@react-google-maps/api";
import Swal from "sweetalert2";
import { toast } from "sonner";
import { useFCM } from "@/hooks/useFCM";

import AttendanceCameraModal from "@/components/AttendanceCameraModal";
import RiderLiveMapModal from "@/components/RiderLiveMapModal";
import { CoffeeRider, DeliverySuccess, TakeJobToast } from "@/components/rider/RiderAnimations";
import { FontScalePicker } from "@/components/fontScale/FontScale";
import InstallPwaPrompt from "@/components/rider/InstallPwaPrompt";
import { splitBizTime, useBusinessDayStart } from "@/hooks/useBusinessDayStart";
import { useRiderLiveSender } from "@/hooks/useRiderLive";

const SHOP_LAT = 16.24813;
const SHOP_LNG = 103.242206;

// หน้าไรเดอร์ไม่แสดงออเดอร์ Shopee ให้ใครเห็นเลย (รวมแอดมิน)
const EXCLUDED_JOB_TYPE = "shopee";

interface Branch {
  id: string;
  name: string;
  lat: number;
  lng: number;
  cut_off_hour: number;
}

interface SavedLocation { id: string; name: string; lat: number; lng: number; address?: string; }
interface UnifiedSearchResult { type: string; name: string; address?: string; lat?: number; lng?: number; distanceText?: string; place_id?: string; }

interface ActiveAttendance {
  id: string;
  check_in: string;
  check_out: string | null;
}

type RiderOrder = Order & { branch_id?: string | null };

interface SupabaseRealtimePayload<T> {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE' | 'TRUNCATE';
  schema: 'public';
  table: string;
  commit_timestamp: string;
  errors: unknown[]; 
  old: T | null; 
  new: T | null; 
}

export default function RiderPage() {
  useFCM();
  const [orders, setOrders] = useState<RiderOrder[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(null);
  
  const [shopLocation, setShopLocation] = useState<{ lat: number; lng: number }>({ lat: SHOP_LAT, lng: SHOP_LNG });
  
  const [locationError, setLocationError] = useState<string | null>(null);
  const [gpsEnabled, setGpsEnabled] = useState<boolean | null>(null);
  
  const [orderLimit, setOrderLimit] = useState<number>(3); 

  const [activeTab, setActiveTab] = useState<"available" | "jobs" | "history">("available");
  
  const [selectedViewOrder, setSelectedViewOrder] = useState<RiderOrder | null>(null);
  const [imageGallery, setImageGallery] = useState<{ urls: string[]; startIndex: number } | null>(null);
  const [imgScale, setImgScale] = useState(1);
  const galleryRef = useRef<HTMLDivElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showDashboard, setShowDashboard] = useState(false);

  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showDeliveryDone, setShowDeliveryDone] = useState(false);
  const hideDeliveryDone = useCallback(() => setShowDeliveryDone(false), []);
  const [takingId, setTakingId] = useState<string | null>(null);
  const [takeToast, setTakeToast] = useState<string | null>(null);
  const [jobsBump, setJobsBump] = useState(0);
  const hideTakeToast = useCallback(() => setTakeToast(null), []);

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null);
  const [riderName, setRiderName] = useState<string>("กำลังโหลด...");

  const [myBranchId, setMyBranchId] = useState<string | null>(null);
  // เวลาตัดรอบจากหน้าตั้งค่าแอดมิน (รวมนาที) อัปเดตเองเมื่อแอดมินเปลี่ยน
  const businessDayStart = useBusinessDayStart();
  const cutOff = splitBizTime(businessDayStart);

  const [isCheckingAuth, setIsCheckingAuth] = useState(true); 

  // 🌟 เพิ่ม State จับเวลาโหลดค้าง (ถ้าเกิน 6 วินาทีให้โชว์ปุ่มทางออกฉุกเฉิน)
  const [isLoadTimeout, setIsLoadTimeout] = useState(false);
  
  useEffect(() => {
    const timer = setTimeout(() => setIsLoadTimeout(true), 6000); // 6 วินาที
    return () => clearTimeout(timer);
  }, []);

  const [showRiderMap, setShowRiderMap] = useState<boolean>(false);

  const [currentUserRole, setCurrentUserRole] = useState<string>("rider");
  const [isEmergencyMode, setIsEmergencyMode] = useState<boolean>(false);

  // 🌟 State สำหรับระบบตอกบัตร
  const [activeAttendance, setActiveAttendance] = useState<ActiveAttendance | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);

  // 🌟 State สำหรับระบบค้นหาหอพัก
  const [locationSearchQuery, setLocationSearchQuery] = useState("");
  const [unifiedResults, setUnifiedResults] = useState<UnifiedSearchResult[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const dbTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const googleTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [cameraAction, setCameraAction] = useState<'in' | 'out'>('in');
  
  const [mapLibraries] = useState<"places"[]>(["places"]);
  const { isLoaded } = useJsApiLoader({
    id: "google-map-script",
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
    libraries: mapLibraries, 
    language: "th",
    region: "TH",
  });

  const showAlert = (title: string, message: string, icon: "success" | "error" | "warning" | "info" = "info") => {
    if (icon === "success") {
      toast.success(title, { description: message });
    } else if (icon === "error") {
      toast.error(title, { description: message });
    } else {
      Swal.fire({ title, text: message, icon, confirmButtonColor: "#3b82f6", confirmButtonText: "รับทราบ" });
    }
  };
  
  const showConfirm = (title: string, message: string, onConfirm: () => void, confirmText = "ยืนยัน", cancelText = "ยกเลิก") => {
    Swal.fire({
      title, text: message, icon: "warning",
      showCancelButton: true, confirmButtonColor: "#3b82f6", cancelButtonColor: "#f43f5e",
      confirmButtonText: confirmText, cancelButtonText: cancelText, reverseButtons: true
    }).then((result) => {
      if (result.isConfirmed) {
        onConfirm();
      }
    });
  };

  const notifyRoles = async (roles: string[], title: string, body: string, link: string) => {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('fcm_token')
        .in('role', roles)
        .not('fcm_token', 'is', null);

      if (data && data.length > 0) {
        const tokens = data.map(u => u.fcm_token);
        await fetch('/api/send-push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tokens, title, message: body, link })
        });
      }
    } catch (e) {
      console.error('Push Error:', e);
    }
  };

  const fetchOrdersAndBranches = useCallback(async (userId: string) => {
    if (!userId) return;

    const { data: limitData } = await supabase.from("store_settings").select("rider_order_limit").eq("id", 1).single();
    if (limitData && limitData.rider_order_limit) setOrderLimit(limitData.rider_order_limit);

    const { data: bData } = await supabase.from("branches").select("*").order("created_at", { ascending: true });
    if (bData) setBranches(bData as Branch[]);

    let myJobsQuery = supabase
      .from("orders")
      .select("*")
      .eq("rider_id", userId);
    
    myJobsQuery = myJobsQuery.or(`job_type.is.null,job_type.neq.${EXCLUDED_JOB_TYPE}`);
    
    // 🌟 แก้ไขจุดที่ 1: เปลี่ยนเป็นดึงจาก "ใหม่ไปเก่า" (false) และเอามาแค่ 150 บิลล่าสุด
    const { data: myJobs } = await myJobsQuery.order("created_at", { ascending: false }).limit(150);

    let availableJobsQuery = supabase
      .from("orders")
      .select("*")
      .is("rider_id", null)
      .or("is_archived.is.null,is_archived.eq.false"); 

    availableJobsQuery = availableJobsQuery.or(`job_type.is.null,job_type.neq.${EXCLUDED_JOB_TYPE}`);
    
    // 🌟 แก้ไขจุดที่ 2: ดึงงานว่างแค่ 150 งานล่าสุดเช่นกัน
    const { data: availableJobs } = await availableJobsQuery.order("created_at", { ascending: false }).limit(150);

    const jobs1 = availableJobs || [];
    const jobs2 = myJobs || [];
    const combined = [...jobs1, ...jobs2];
    const uniqueOrders = Array.from(new Map(combined.map((item) => [item.id, item])).values());
    const activeOrders = uniqueOrders.filter((order) => order.is_deleted !== true);
    
    // 🌟 สลับให้เรียงลำดับ "เก่าไปใหม่" อีกครั้งก่อนแสดงผล เพื่อให้ UI เรียงบิลบนจอเหมือนเดิม
    activeOrders.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    
    setOrders(activeOrders as RiderOrder[]);
  }, []);

  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let currentUserId = "";

    const checkAuthAndInit = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        window.location.href = "/login";
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("username, branch_id, role, is_approved") // 🌟 ดึง is_approved มาด้วย
        .eq("id", session.user.id)
        .single();

      if (profile?.role === 'kitchen') {
        if (profile.branch_id) {
          const { data: branchData } = await supabase.from("branches").select("slug").eq("id", profile.branch_id).single();
          const slugToUse = branchData?.slug || profile.branch_id;
          window.location.href = `/board/${slugToUse}`;
        } else {
          window.location.href = "/login";
        }
        return;
      }

      setCurrentUser(session.user);
      currentUserId = session.user.id;
      setRiderName(profile?.username || "ไรเดอร์");
      setCurrentUserRole(profile?.role || "rider");
      
      const { data: settings } = await supabase.from("store_settings").select("emergency_reveal_contacts").eq("id", 1).single();
      if (settings) {
        setIsEmergencyMode(settings.emergency_reveal_contacts);
      }

      const isSuper = profile?.role === 'superadmin' || profile?.role === 'admin';
      
      // 🌟 1. ดักจับพนักงานใหม่ หรือคนที่ถูกแอดมินบล็อกสิทธิ์
      // ถ้า is_approved เป็น false ให้เตะเข้าหน้าบล็อกทันที
      // ไม่มี profile (เช่น บัญชีที่ถูกลบแค่ profile) ก็ต้องบล็อกด้วย
      // ยังไม่อนุมัติ → หน้า /pending (จะพาเข้าหน้านี้เองเมื่ออนุมัติ)
      if (profile && profile.is_approved !== true && !isSuper) {
        window.location.href = "/pending";
        return;
      }
      if (!profile && !isSuper) {
        setIsCheckingAuth(false);
        setMyBranchId(null); 
        return;
      }
      
      // 🌟 2. ดึงข้อมูลการตอกบัตร
      if (!isSuper) {
        const { data: attData } = await supabase
          .from("rider_attendance")
          .select("id, check_in, check_out")
          .eq("rider_id", session.user.id)
          .is("check_out", null)
          .order("check_in", { ascending: false })
          .limit(1)
          .single();
        setActiveAttendance(attData || null);
      }

      // 🌟 3. กำหนดสาขาให้ไรเดอร์ (ถ้า branch_id เป็น null แต่ผ่านการอนุมัติแล้ว แปลว่าเห็นทุกสาขา)
      if (profile?.branch_id) {
        setMyBranchId(profile.branch_id);
        const { data: branchData } = await supabase.from("branches").select("lat, lng").eq("id", profile.branch_id).single();
        if (branchData) {
          setShopLocation({ lat: branchData.lat, lng: branchData.lng });
        }
      } else {
        setMyBranchId("all"); // 🌟 กำหนดให้เป็น 'all' จะได้ไม่โดนบล็อก
      }
      
      await fetchOrdersAndBranches(currentUserId);
      setIsCheckingAuth(false);
    };

    checkAuthAndInit();

    const settingsChannel = supabase.channel("public:store_settings_rider")
      .on(
        "postgres_changes", 
        { event: "UPDATE", schema: "public", table: "store_settings" }, 
        (payload: { new: { emergency_reveal_contacts?: boolean } }) => {
          if (payload.new && typeof payload.new.emergency_reveal_contacts !== 'undefined') {
            setIsEmergencyMode(payload.new.emergency_reveal_contacts);
          }
        }
      ).subscribe();

    return () => { 
      supabase.removeChannel(settingsChannel);
    };
  }, [fetchOrdersAndBranches, currentUserRole]); // Added currentUserRole to dependencies

  const handleRealtimeUpdate = useCallback((payload: SupabaseRealtimePayload<RiderOrder>) => {
    const { eventType, new: newRecord, old: oldRecord, table } = payload;
    
    if (table !== 'orders' || !currentUser) return;
    
    switch (eventType) {
      case 'INSERT': {
        const newOrder = newRecord as RiderOrder;
        const isAvailableForMe = 
          newOrder.rider_id === null &&
          !newOrder.is_deleted &&
          !newOrder.is_archived &&
          ["New", "ออเดอร์ใหม่", "กำลังทำ", "รับงาน"].includes(newOrder.status) &&
          (myBranchId === "all" || newOrder.branch_id === myBranchId) &&
          newOrder.job_type !== EXCLUDED_JOB_TYPE;

        if (isAvailableForMe) {
          setOrders(prevOrders => {
            if (prevOrders.some(o => o.id === newOrder.id)) return prevOrders;
            return [...prevOrders, newOrder].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          });
          toast.info("มีงานใหม่เข้า! 🛵", { description: `ออเดอร์ #${newOrder.order_number}` });
        }
        break;
      }

      case 'UPDATE': {
        const updatedOrder = newRecord as RiderOrder;

        setOrders(prevOrders => {
          const existingOrderIndex = prevOrders.findIndex(o => o.id === updatedOrder.id);
          const existingOrder = existingOrderIndex !== -1 ? prevOrders[existingOrderIndex] : null;
          
          // 🌟 1. ประกอบร่างข้อมูล: ถ้า Supabase ส่งข้อมูลมาไม่ครบ ให้เอาข้อมูลเดิมในเครื่องมาเติมให้เต็ม
          const mergedOrder = existingOrder ? { ...existingOrder, ...updatedOrder } : updatedOrder;

          // 🌟 2. ใช้ mergedOrder ในการเช็คเงื่อนไขแทน
          const isMyJob = mergedOrder.rider_id === currentUser.id && !mergedOrder.is_archived && !mergedOrder.is_deleted && mergedOrder.job_type !== EXCLUDED_JOB_TYPE;
          
          const isAvailableJob = 
            mergedOrder.rider_id === null &&
            !mergedOrder.is_deleted &&
            !mergedOrder.is_archived &&
            ["New", "ออเดอร์ใหม่", "กำลังทำ", "รับงาน"].includes(mergedOrder.status) &&
            (myBranchId === "all" || mergedOrder.branch_id === myBranchId) &&
            mergedOrder.job_type !== EXCLUDED_JOB_TYPE;
          
          const shouldBeVisible = isMyJob || isAvailableJob;

          if (shouldBeVisible) {
            if (existingOrderIndex !== -1) {
              const newOrders = [...prevOrders];
              newOrders[existingOrderIndex] = mergedOrder; // อัปเดตด้วยข้อมูลที่ประกอบร่างแล้ว
              return newOrders;
            } else {
              return [mergedOrder, ...prevOrders].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
            }
          } else {
            if (existingOrderIndex !== -1) {
              return prevOrders.filter(o => o.id !== updatedOrder.id);
            }
          }
          return prevOrders;
        });
        break;
      }

      case 'DELETE': {
        const deletedOrder = oldRecord as RiderOrder;
        if(deletedOrder.id) {
          setOrders(prevOrders => prevOrders.filter(o => o.id !== deletedOrder.id));
        }
        break;
      }
      default:
        break;
    }
  }, [currentUser, myBranchId]);

  useEffect(() => {
    if (!currentUser) return;
    const userId = currentUser.id;
    let hasSubscribed = false;

    const onOrderChange = (payload: SupabaseRealtimePayload<RiderOrder>) => handleRealtimeUpdate(payload);
    // ให้ Supabase คัดออเดอร์ Shopee ทิ้งตั้งแต่ต้นทาง (หน้าไรเดอร์ไม่แสดงอยู่แล้ว) → ประหยัดเน็ต/แบต/โควตา
    const notShopee = `job_type=neq.${EXCLUDED_JOB_TYPE}`;

    const riderChannel: RealtimeChannel = supabase.channel("orders-channel");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (riderChannel as any)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders", filter: notShopee }, onOrderChange)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: notShopee }, onOrderChange)
      // DELETE กรองตามคอลัมน์ไม่ได้ ฟังทั้งหมด (เกิดไม่บ่อย)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "orders" }, onOrderChange)
      .subscribe((status: string) => {
        if (status !== "SUBSCRIBED") return;
        // ต่อกลับได้หลังเน็ตหลุด → ดึงใหม่ เก็บสิ่งที่พลาดไประหว่างหลุด
        if (hasSubscribed) fetchOrdersAndBranches(userId);
        hasSubscribed = true;
      });

    const onOnline = () => fetchOrdersAndBranches(userId);
    window.addEventListener("online", onOnline);

    return () => {
      window.removeEventListener("online", onOnline);
      supabase.removeChannel(riderChannel);
    };
  }, [currentUser, handleRealtimeUpdate, fetchOrdersAndBranches]);

  // สถานะเข้างาน/ออกงานแบบสด (เช่น แอดมินกดให้ออกงานจากอีกเครื่อง)
  // ต้องเปิด Realtime ให้ตาราง rider_attendance ก่อน: migration 20261129_rider_attendance_realtime.sql
  useEffect(() => {
    if (!currentUser) return;
    type AttRow = ActiveAttendance & { rider_id?: string };
    const attChannel = supabase
      .channel(`rider-attendance-${currentUser.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rider_attendance", filter: `rider_id=eq.${currentUser.id}` },
        (payload: { eventType: string; new: Partial<AttRow>; old: Partial<AttRow> }) => {
          if (payload.eventType === "DELETE") {
            setActiveAttendance((prev) => (prev && prev.id === payload.old.id ? null : prev));
            return;
          }
          const row = payload.new;
          if (!row.id || !row.check_in) return;
          if (row.check_out) {
            setActiveAttendance((prev) => (prev && prev.id === row.id ? null : prev));
          } else {
            setActiveAttendance({ id: row.id, check_in: row.check_in, check_out: null });
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(attChannel);
    };
  }, [currentUser]);

  // 🌟 Auto-sync when app comes to foreground
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && currentUser) {
        console.log("App is visible, auto-syncing orders...");
        fetchOrdersAndBranches(currentUser.id);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser, currentUserRole, fetchOrdersAndBranches]);

  const reportLocation = useRiderLiveSender(currentUser?.id);

  useEffect(() => {
    if (!currentUser) return;
    if (!navigator.geolocation) {
      setGpsEnabled(false);
      setLocationError("เบราว์เซอร์ไม่รองรับ GPS");
      return;
    }

    const initLocation = () => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setGpsEnabled(true);
          setLocationError(null);
          setMyLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
          reportLocation(position.coords.latitude, position.coords.longitude, position.coords.accuracy);
        },
        (error) => {
          console.error("GPS Init Error:", error);
          setGpsEnabled(false);
          handleLocationError(error);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
    };

    const handleLocationError = (error: GeolocationPositionError) => {
      let msg = "กรุณาเปิด GPS";
      switch(error.code) {
        case error.PERMISSION_DENIED: msg = "คุณไม่อนุญาตให้ใช้ GPS กรุณาเปิดการตั้งค่า Safari/เบราว์เซอร์"; break;
        case error.POSITION_UNAVAILABLE: msg = "ข้อมูลพิกัดไม่พร้อมใช้งานในขณะนี้"; break;
        case error.TIMEOUT: msg = "หมดเวลาค้นหาพิกัด (ลองเปิดแอปใหม่)"; break;
      }
      setLocationError(msg);
      if(error.code !== error.PERMISSION_DENIED) {
        setMyLocation(null); 
      }
    };

    initLocation(); 

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (position.coords.accuracy > 150) {
          console.warn(`[GPS] Ignore low accuracy: ${position.coords.accuracy}m`);
          return;
        }

        setGpsEnabled(true);
        setLocationError(null);
        setMyLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
        // ส่งพิกัดสด (เฉพาะตอนมีคนเปิดแผนที่) + บันทึก DB ไม่เกินนาทีละครั้ง
        reportLocation(position.coords.latitude, position.coords.longitude, position.coords.accuracy);
      },
      (error) => {
        console.error("GPS Watch Error:", error);
        if(error.code === error.PERMISSION_DENIED) {
          setGpsEnabled(false);
        }
        handleLocationError(error);
      },
      { 
        enableHighAccuracy: true, 
        maximumAge: 0,
        timeout: 15000 
      }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [currentUser, reportLocation]);

  useEffect(() => {
    if (imageGallery && galleryRef.current) {
      const target = galleryRef.current.children[imageGallery.startIndex] as HTMLElement;
      if (target) {
        galleryRef.current.scrollLeft = target.offsetLeft;
      }
    }
  }, [imageGallery]);

  const scrollGallery = (direction: "left" | "right") => {
    setImgScale(1);
    if (galleryRef.current) {
      const { clientWidth } = galleryRef.current;
      const scrollAmount = direction === "left" ? -clientWidth : clientWidth;
      galleryRef.current.scrollBy({ left: scrollAmount, behavior: "smooth" });
    }
  };

  const getDistanceFromLatLonInKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; 
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  // 🌟 ฟังก์ชันเช็คระยะก่อนเปิดกล้อง
  const handleOpenAttendanceCamera = (action: 'in' | 'out') => {
    // ถ้าไม่ใช่ Superadmin หรือ Admin ให้เช็คระยะทาง
    if (currentUserRole !== "superadmin" && currentUserRole !== "admin") {
      if (!myLocation) {
        showAlert("แจ้งเตือน", "กำลังค้นหาตำแหน่งของคุณ กรุณารอสักครู่...", "warning");
        return;
      }
      const distanceToShop = getDistanceFromLatLonInKm(myLocation.lat, myLocation.lng, SHOP_LAT, SHOP_LNG) * 1000;
      if (distanceToShop > 100) {
        showAlert(
          "อยู่ไกลจากร้านเกินไป ❌", 
          `ต้องอยู่ในรัศมี 100 เมตรจากร้านเพื่อถ่ายรูปเข้า/ออกงาน\n(ตอนนี้ห่าง ${Math.round(distanceToShop)} เมตร)`, 
          "error"
        );
        return;
      }
    }
    // ถ้าระยะผ่าน ให้เปิดกล้อง
    setCameraAction(action);
    setShowCameraModal(true);
  };
  
  const handleTakeJob = async (order: RiderOrder) => {
    if (!currentUser) return;
    
    const isSuper = currentUserRole === "superadmin" || currentUserRole === "admin";

    if (activeOrders.length >= orderLimit && !isSuper) {
      showAlert("รับงานไม่ได้ ❌", `แอดมินจำกัดให้ถือบิลพร้อมกันได้ไม่เกิน ${orderLimit} งานครับ ส่งของในมือให้เสร็จก่อนนะ`, "warning");
      return;
    }

    // 🌟 เช็คระยะ 100 เมตรสำหรับรับงาน (เช็คว่าใกล้สาขาไหนที่สุดในระบบ)
    if (!isSuper) {
      if (!myLocation) {
        showAlert("แจ้งเตือน", "กำลังค้นหาตำแหน่งของคุณ กรุณารอสักครู่", "warning");
        return;
      }

      let minDistance = Infinity;
      branches.forEach(b => {
        if (b.lat && b.lng) {
          const dist = getDistanceFromLatLonInKm(myLocation.lat, myLocation.lng, b.lat, b.lng) * 1000;
          if (dist < minDistance) {
            minDistance = dist;
          }
        }
      });

      // ดึงระยะห่างของสาขาที่เป็นเจ้าของออเดอร์โดยตรง (เผื่อเอาไว้เช็คคู่กัน)
      const orderBranch = branches.find(b => String(b.id) === String(order.branch_id));
      let distToOrderBranch = Infinity;
      if (orderBranch && orderBranch.lat && orderBranch.lng) {
        distToOrderBranch = getDistanceFromLatLonInKm(myLocation.lat, myLocation.lng, orderBranch.lat, orderBranch.lng) * 1000;
      }

      // 🌟 ให้ผ่านถ้าระยะห่างจากสาขาที่ใกล้ที่สุด <= 100 เมตร หรือ ระยะห่างจากสาขาของออเดอร์ <= 100 เมตร
      if (minDistance > 100 && distToOrderBranch > 100) {
        showAlert(
          "คุณอยู่ไกลจากร้านเกินไป ❌", 
          `ต้องอยู่ในรัศมี 100 เมตรจากสาขาเพื่อรับงาน\n(ตอนนี้ห่าง ${Math.round(Math.min(minDistance, distToOrderBranch))} เมตร)`, 
          "error"
        );
        return;
      }
    }

    const { data } = await supabase
      .from("orders")
      .update({ rider_id: currentUser.id, rider_name: riderName, start_time: new Date().toISOString() })
      .eq("id", order.id)
      .is("rider_id", null)
      .select();
      
    if (data && data.length > 0) {
      // อนิเมชั่น: ปุ่มเป็น "รับแล้ว!" → การ์ดพุ่งลงแท็บงานของฉัน → แท็บเด้ง
      setTakingId(order.id);
      setTakeToast(order.order_number);
      setTimeout(() => {
        setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...data[0] } : o));
        setTakingId(null);
        setJobsBump(n => n + 1);
      }, 1100);

      notifyRoles(
        ['admin', 'superadmin', 'kitchen'], 
        "🛵 ไรเดอร์รับงานแล้ว", 
        `${riderName} รับออเดอร์ #${order.order_number}`, 
        `/board/${order.branch_id}`
      );
    } else {
      showAlert("อ๊ะ!", "งานนี้มีเพื่อนไรเดอร์ท่านอื่นกดรับไปก่อนแล้วครับ 😢", "error");
      fetchOrdersAndBranches(currentUser.id);
    }
  };

  const handleRiderAction = async (order: RiderOrder) => {
    let nextStatus = "";
    let confirmMsg = "";
    
    if (order.status === "รับงาน") { nextStatus = "ส่งแล้ว/เสร็จ"; confirmMsg = "ส่งอาหารให้ลูกค้าเรียบร้อยแล้วใช่ไหม?"; }

    if (!nextStatus) return;

    showConfirm(
      "ยืนยันการดำเนินการ", confirmMsg,
      async () => {
        const updateData: { status: string; end_time?: string } = { status: nextStatus };
        if (nextStatus === "ส่งแล้ว/เสร็จ") updateData.end_time = new Date().toISOString();

        // ✨ 1. อัปเดตหน้าจอทันที (Optimistic UI) ให้การ์ดเด้งไปประวัติเลย ลื่นไหลสุดๆ
        setOrders(prev => prev.map(o => 
          o.id === order.id ? { ...o, status: nextStatus, end_time: updateData.end_time || o.end_time } : o
        ));
        
        // 🚨 2. ส่งข้อมูลไปอัปเดตเบื้องหลัง
        const { error } = await supabase.from("orders").update(updateData).eq("id", order.id);
        
        if (error) {
          showAlert("เกิดข้อผิดพลาด", "อัปเดตไม่สำเร็จ", "error");
          fetchOrdersAndBranches(currentUser!.id); // ถ้าเน็ตหลุด ค่อยโหลดข้อมูลเก่ากลับมาโชว์
        } else {
          if (nextStatus === "ส่งแล้ว/เสร็จ") {
            setShowDeliveryDone(true);
            notifyRoles(
              ['admin', 'superadmin'], 
              "✅ ส่งลูกค้าสำเร็จ", 
              `${riderName} ส่งออเดอร์ #${order.order_number} เรียบร้อยแล้ว`, 
              `/board/${order.branch_id}`
            );
          }
        }
      }, "ยืนยัน", "ยกเลิก"
    );
  };

  const handleDropJob = async (orderId: string) => {
    if (!currentUser) return;
    showConfirm(
      "คืนงานใช่ไหม?", "งานนี้จะถูกปลดล็อกให้ไรเดอร์ท่านอื่นแย่งรับได้นะครับ",
      async () => {
        const { error } = await supabase.from("orders").update({ rider_id: null, rider_name: null, start_time: null }).eq("id", orderId);
        if (error) {
          showAlert("เกิดข้อผิดพลาด", "ไม่สามารถคืนงานได้", "error");
        } else {
          showAlert("เรียบร้อย!", "คืนงานให้ระบบกลางแล้ว", "success");
          setActiveTab("available");
          fetchOrdersAndBranches(currentUser.id);

          const orderNum = orders.find(o => o.id === orderId)?.order_number || "ล่าสุด";
          notifyRoles(
            ['admin', 'superadmin'], 
            "⚠️ ไรเดอร์คืนงาน", 
            `${riderName} คืนออเดอร์ #${orderNum}`, 
            `/board/${myBranchId}`
          );
        }
      }, "คืนงาน", "ยกเลิก"
    );
  };

  const calculateRoute = (order: RiderOrder) => {
    // 🌟 1. ดักจับลิงก์ทุกประเภท (http, https, maps., share.google, goo.gl)
    if (
      order.address && 
      (order.address.startsWith("http") || 
      order.address.includes("maps.") || 
      order.address.includes("goo.gl") || 
      order.address.includes("share.google"))
    ) {
      // ถ้าลูกค้าลืมใส่ https:// ให้เติมให้เพื่อไม่ให้เบราว์เซอร์เอ๋อ
      const finalUrl = order.address.startsWith("http") ? order.address : `https://${order.address}`;
      window.open(finalUrl, "_blank");
      return;
    }

    const isSuper = currentUserRole === "superadmin" || currentUserRole === "admin";
    if (!myLocation && !isSuper) { 
      showAlert("รอก่อนนะ", "กำลังหาตำแหน่งของคุณอยู่ครับ 📡", "warning"); 
      return; 
    }

    // 🌟 2. ถ้าระบบมีพิกัด lat, lng (ปักหมุดเป๊ะๆ) -> ให้เปิดโหมดนำทาง (Directions)
    if (order.lat && order.lng) { 
      const lat = myLocation?.lat || SHOP_LAT;
      const lng = myLocation?.lng || SHOP_LNG;
      const url = `https://www.google.com/maps/dir/?api=1&origin=${lat},${lng}&destination=${order.lat},${order.lng}&travelmode=driving`;
      window.open(url, "_blank");
      return;
    }

    // 🌟 3. ถ้าเป็นแค่ข้อความที่อยู่ธรรมดา -> ให้เปิดโหมดค้นหาสถานที่ (Search)
    if (order.address) {
      const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address)}`;
      window.open(url, "_blank");
      return;
    }

    showAlert("ขออภัย", "ออเดอร์นี้ไม่มีทั้งลิงก์แผนที่และไม่มีการระบุสถานที่ครับ", "error"); 
  };

  // 🌟 ฟังก์ชันค้นหาหอพัก (ค้นทั้งในฐานข้อมูลร้าน และ Google Maps)
  const handleLocationSearch = (text: string) => {
    setLocationSearchQuery(text);
    if (dbTimeoutRef.current) clearTimeout(dbTimeoutRef.current);
    if (googleTimeoutRef.current) clearTimeout(googleTimeoutRef.current);
    
    if (text.trim().length < 2) {
      setUnifiedResults([]);
      setShowSuggestions(false);
      return;
    }

    dbTimeoutRef.current = setTimeout(async () => {
      const { data: storeData } = await supabase.from("saved_locations").select("*").ilike("name", `%${text}%`).limit(5);
      let storeResults: UnifiedSearchResult[] = [];
      if (storeData && storeData.length > 0) {
        storeResults = (storeData as SavedLocation[]).map((loc) => ({
          type: "store" as const,
          name: loc.name,
          address: loc.address || "หมุดบันทึก",
          lat: loc.lat,
          lng: loc.lng,
          distanceText: myLocation ? `${getDistanceFromLatLonInKm(myLocation.lat, myLocation.lng, loc.lat, loc.lng).toFixed(1)} km` : "",
        }));
      }
      setUnifiedResults(storeResults);
      setShowSuggestions(storeResults.length > 0);
    }, 150);

    googleTimeoutRef.current = setTimeout(async () => {
      if (isLoaded && window.google) {
        const service = new window.google.maps.places.AutocompleteService();
        service.getPlacePredictions(
          {
            input: text,
            componentRestrictions: { country: "th" },
            locationBias: { radius: 20000, center: { lat: shopLocation.lat, lng: shopLocation.lng } },
          },
          (predictions, status) => {
            if (status === window.google.maps.places.PlacesServiceStatus.OK && predictions) {
              const googleResults = predictions.slice(0, 3).map((p) => ({
                type: "google" as const,
                place_id: p.place_id,
                name: p.structured_formatting.main_text,
                address: p.structured_formatting.secondary_text || "Google Maps",
              }));
              setUnifiedResults((prev) => {
                const combined = [...prev, ...googleResults];
                setShowSuggestions(combined.length > 0);
                return combined;
              });
            }
          }
        );
      }
    }, 1500);
  };

  // 🌟 ฟังก์ชันเมื่อไรเดอร์กดเลือกสถานที่ ให้เปิด Google Maps นำทางทันที!
  const selectUnifiedResult = (item: UnifiedSearchResult) => {
    setShowSuggestions(false);
    setLocationSearchQuery(""); 
    
    const lat = myLocation?.lat || shopLocation.lat;
    const lng = myLocation?.lng || shopLocation.lng;

    if (item.type === "store" && item.lat && item.lng) {
      const url = `https://www.google.com/maps/dir/?api=1&origin=${lat},${lng}&destination=${item.lat},${item.lng}&travelmode=driving`;
      window.open(url, "_blank");
    } else if (item.type === "google" && item.place_id && isLoaded) {
      const geocoder = new window.google.maps.Geocoder();
      geocoder.geocode({ placeId: item.place_id }, (results, status) => {
        if (status === "OK" && results && results[0]) {
          const loc = results[0].geometry.location;
          const url = `https://www.google.com/maps/dir/?api=1&origin=${lat},${lng}&destination=${loc.lat()},${loc.lng()}&travelmode=driving`;
          window.open(url, "_blank");
        } else {
          showAlert("เกิดข้อผิดพลาด", "ไม่สามารถดึงพิกัดจาก Google Maps ได้", "error");
        }
      });
    }
  };

  const handleLogout = () => {
    showConfirm(
      "ออกจากระบบ?", "คุณต้องการออกจากระบบใช่หรือไม่?",
      async () => { await supabase.auth.signOut({ scope: "local" }); window.location.href = "/login"; }, "ออกจากระบบ", "ยกเลิก"
    );
  };

  // การ์ดเรียงจากเก่าไปใหม่ (ออเดอร์ที่รอนานสุดอยู่ใบแรก)
  const oldestFirst = (a: RiderOrder, b: RiderOrder) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  const availableOrders = orders
    .filter((o) => {
      if (o.rider_id || !["New", "ออเดอร์ใหม่", "กำลังทำ", "รับงาน"].includes(o.status)) return false;
      if (myBranchId === "all") return true;
      return o.branch_id === myBranchId;
    })
    .sort(oldestFirst);
  const activeOrders = orders
    .filter((o) => o.rider_id === currentUser?.id && o.status !== "ส่งแล้ว/เสร็จ")
    .sort(oldestFirst);
  const completedOrders = orders.filter((o) => o.rider_id === currentUser?.id && o.status === "ส่งแล้ว/เสร็จ");
  
  const lateRiderOrders = activeOrders.filter(o => 
    o.status === "รับงาน" && Math.floor((currentTime - new Date(o.created_at).getTime()) / 60000) >= 35
  );
  const hasLateRiderOrder = lateRiderOrders.length > 0;

  const shiftCompletedOrders = useMemo(() => {
    const now = new Date();
    const shiftStart = new Date(now);
    if (now.getHours() < cutOff.h || (now.getHours() === cutOff.h && now.getMinutes() < cutOff.m)) {
      shiftStart.setDate(shiftStart.getDate() - 1);
    }
    shiftStart.setHours(cutOff.h, cutOff.m, 0, 0);

    return completedOrders
      .filter((order) => {
        const orderDate = new Date(order.end_time || order.created_at);
        return orderDate >= shiftStart;
      })
      .sort((a: RiderOrder, b: RiderOrder) => {
        const timeA = new Date(a.end_time || a.created_at).getTime();
        const timeB = new Date(b.end_time || b.created_at).getTime();
        return timeB - timeA;
      });
  }, [completedOrders, cutOff.h, cutOff.m]);

  const getRiderStatusDisplay = (status: string) => {
    if (status === "New" || status === "ออเดอร์ใหม่") return { text: "ออเดอร์เข้าใหม่", color: "bg-blue-500/20 text-blue-300 border-blue-400/30" };
    if (status === "กำลังทำ") return { text: "ครัวกำลังทำอาหาร", color: "bg-amber-500/20 text-amber-300 border-amber-400/30", icon: <ChefHat size={12} className="mr-1" /> };
    if (status === "รับงาน") return { text: "ของเสร็จแล้ว! ไปรับได้เลย", color: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30 shadow-sm animate-pulse", icon: <PackageCheck size={12} className="mr-1" /> };
    return { text: status, color: "bg-slate-700/50 text-slate-300 border-slate-500/50" };
  };

  const getStatusPill = (status: string) => {
    if (status === "New" || status === "ออเดอร์ใหม่") return { text: "ออเดอร์เข้าใหม่", dot: "bg-blue-600", color: "text-blue-900" };
    if (status === "กำลังทำ") return { text: "ครัวกำลังทำอาหาร", dot: "bg-amber-500", color: "text-amber-800" };
    if (status === "รับงาน") return { text: "ของเสร็จแล้ว ไปส่งเลย!", dot: "bg-emerald-500", color: "text-emerald-800" };
    return { text: status, dot: "bg-slate-400", color: "text-slate-700" };
  };

  const renderCard = (order: RiderOrder, idx: number, branch?: Branch) => {
    const isMainBranch = branch?.id === branches[0]?.id;
    const isAddressUrl = order.address && (order.address.startsWith("http") || order.address.includes("maps."));
    const elapsedMinutes = Math.floor((currentTime - new Date(order.created_at).getTime()) / 60000);
    const isLate = order.status === "รับงาน" && elapsedMinutes >= 35;
    const isNearLate = order.status === "รับงาน" && elapsedMinutes >= 30;
    const pill = getStatusPill(order.status);
    const images = order.image_url ? order.image_url.split(",").filter(Boolean) : [];
    const isTransfer = !!order.payment_method?.includes("โอน");
    const isTaking = takingId === order.id;

    return (
      <article
        key={order.id}
        className={`w-[86vw] max-w-90 h-full shrink-0 snap-center rounded-[20px] overflow-hidden flex flex-col text-white transform-gpu ${isMainBranch ? "bg-red-700 shadow-lg shadow-red-700/25" : "bg-blue-900 shadow-lg shadow-blue-900/25"} ${isLate ? "ring-[3px] ring-amber-400" : ""} ${isTaking ? "gl-fly" : ""}`}
        style={{ animation: `fadeIn 0.5s ease-out ${idx * 0.05}s both`, willChange: "transform, opacity" }}
      >
        <div className="flex-1 min-h-0 overflow-y-auto hide-scrollbar p-3 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[1.375rem] font-extrabold leading-none mr-0.5">{order.order_number}</span>
            <span className="text-xs font-bold px-1.5 py-0.5 rounded-md bg-black/30 truncate max-w-24">{branch?.name || "ไม่ระบุ"}</span>
            {order.job_type && <span className="text-xs font-bold px-1.5 py-0.5 rounded-md bg-white/20">{order.job_type}</span>}
            {order.status !== "ส่งแล้ว/เสร็จ" && (
              <span
                className={`ml-auto flex items-center gap-1 text-[0.8125rem] font-bold px-1.5 py-0.5 rounded-md ${
                  isLate ? "bg-white text-rose-800" : isNearLate ? "bg-amber-400 text-amber-950" : "bg-black/30"
                }`}
              >
                {isLate ? <AlertTriangle size={14} className="animate-wiggle" /> : <Clock size={14} />}
                {elapsedMinutes} นาที{isLate ? " ด่วน!" : ""}
              </span>
            )}
          </div>

          {order.has_drink && order.status !== "ส่งแล้ว/เสร็จ" && (
            <div className="flex items-center gap-2.5 bg-white text-sky-950 rounded-[14px] px-3 py-2 ring-[3px] ring-sky-300">
              <span className="w-10 h-10 shrink-0 rounded-xl bg-sky-600 text-white flex items-center justify-center">
                <CupSoda size={24} />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-[1.1875rem] font-extrabold">มีน้ำ อย่าลืมหยิบ!</span>
                <span className="text-[0.8125rem] font-semibold text-sky-700">เช็กให้ครบก่อนออกจากร้าน</span>
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 bg-white ${pill.color} text-[0.8125rem] font-bold px-2.5 py-0.5 rounded-full`}>
              <span className={`w-2 h-2 rounded-full ${pill.dot}`} />
              {pill.text}
            </span>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setSelectedViewOrder(order); setShowContactInfo(false); }}
              className="flex items-center gap-1 text-[0.8125rem] font-bold px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 active:scale-95 transition cursor-pointer"
            >
              <Eye size={14} /> ดูข้อมูล
            </button>
          </div>

          {order.address && (
            <div className="flex gap-2 items-start bg-black/25 rounded-xl px-2.5 py-2">
              <MapPin size={22} className="shrink-0 mt-0.5" />
              {isAddressUrl ? (
                <span className="text-lg font-bold text-blue-200 underline flex items-center">
                  <LinkIcon size={18} className="mr-1" /> ลิงก์แผนที่ลูกค้า
                </span>
              ) : (
                <span className="text-lg font-bold leading-snug line-clamp-3">{order.address}</span>
              )}
            </div>
          )}

          {order.menu && (
            <div className="bg-black/15 rounded-lg px-2.5 py-2 text-[1.0625rem] font-semibold leading-snug whitespace-pre-line">
              {order.menu}
            </div>
          )}

          {images.length > 0 && (
            <div className="flex flex-col gap-1.5 items-center">
              {images.map((url, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={(e) => { e.stopPropagation(); setImageGallery({ urls: images, startIndex: i }); }}
                  className="relative w-[65%] rounded-xl overflow-hidden border border-white/20 cursor-pointer group/img bg-black/10"
                  style={{ aspectRatio: "9/16" }}
                >
                  <Image src={mediaUrl(url)} fill sizes="(max-width: 768px) 100vw, 33vw" alt="รูปประกอบออเดอร์" className="object-cover group-hover/img:scale-105 transition-transform duration-500" />
                </button>
              ))}
            </div>
          )}

          {order.details && (
            <div className="bg-amber-400/20 border border-amber-400/40 rounded-lg px-2.5 py-1.5">
              <div className="text-xs font-bold text-amber-200 flex items-center gap-1">
                <AlertTriangle size={12} /> โน้ตจากลูกค้า
              </div>
              <div className="text-[0.9375rem] leading-snug line-clamp-3">{order.details}</div>
            </div>
          )}

          <div className="mt-auto flex items-center justify-between gap-2 bg-black/25 rounded-lg px-3 py-1.5">
            <span className="flex items-center gap-1.5 text-sm font-bold">
              <Clock size={16} />
              {order.start_time ? new Date(order.start_time).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : "-"}
            </span>
            {isTransfer ? (
              <span className="text-base font-extrabold px-2.5 py-0.5 rounded-lg bg-blue-600">โอนแล้ว</span>
            ) : (
              order.total_price > 0 && (
                <span className="flex items-center gap-2">
                  <span className="text-2xl font-extrabold tabular-nums">฿{order.total_price}</span>
                  {order.payment_method && (
                    <span className="text-[0.8125rem] font-bold px-1.5 py-0.5 rounded-md bg-white/25">{order.payment_method}</span>
                  )}
                </span>
              )
            )}
          </div>
        </div>

        <div className="shrink-0 bg-black/20 px-3 py-2.5 flex flex-col gap-2">
          {activeTab === "available" && isTaking ? (
            <div className="gl-btn-ok w-full h-11 rounded-xl bg-emerald-500 text-white text-[1.0625rem] font-extrabold flex items-center justify-center gap-2">
              <CheckCircle2 size={22} /> รับแล้ว!
            </div>
          ) : activeTab === "available" ? (
            <button
              disabled={!!takingId}
              onClick={() => handleTakeJob(order)}
              className="w-full h-11 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-[1.0625rem] font-extrabold flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer shadow-md"
            >
              <Zap size={18} className="fill-blue-600 text-blue-600" /> กดรับงานนี้
            </button>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => calculateRoute(order)}
                  className="h-10 rounded-xl border border-white/30 bg-black/25 hover:bg-black/40 text-base font-bold flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer"
                >
                  <Navigation size={20} /> นำทาง
                </button>
                <button
                  onClick={() => handleDropJob(order.id)}
                  className="h-10 rounded-xl border border-white/30 bg-white/10 hover:bg-rose-600 hover:border-rose-600 text-base font-bold flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer"
                >
                  <X size={20} /> คืนงาน
                </button>
              </div>
              <button
                onClick={() => handleRiderAction(order)}
                disabled={!canAction(order)}
                className={`h-12 rounded-xl text-lg font-extrabold flex items-center justify-center gap-2 transition ${
                  canAction(order)
                    ? "bg-white hover:bg-slate-100 text-slate-900 shadow-md active:scale-95 cursor-pointer"
                    : "border border-dashed border-white/40 bg-black/20 text-white/80 cursor-not-allowed"
                }`}
              >
                {canAction(order) && <CheckCircle2 size={24} className="text-emerald-600" />}
                {getActionBtnLabel(order)}
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  if (isCheckingAuth)
    return (
      <div className="h-dvh bg-slate-50 flex flex-col items-center justify-center text-slate-800 overflow-hidden">
        <div className="relative flex flex-col items-center w-64 h-64 justify-center">
          <div className="text-[5rem] z-10 animate-bike-bounce drop-shadow-xl relative mb-2">
            🛵
            <div className="absolute -left-2 bottom-4 w-4 h-4 bg-slate-300 rounded-full animate-ping opacity-60" style={{ animationDuration: '0.8s' }}></div>
          </div>
          <div className="absolute bottom-18 w-48 h-1.5 overflow-hidden rounded-full opacity-60">
            <div className="w-[200%] h-full animate-dash-lines"></div>
          </div>
          <h2 className="mt-4 font-black text-sm tracking-wider text-slate-600 flex items-center gap-2">
            <div className="w-4 h-4 border-2 border-slate-300 border-t-blue-600 rounded-full animate-spin"></div>
            กำลังเตรียมระบบ...
          </h2>
        </div>

        {/* 🌟 แสดงปุ่มแก้ปัญหาเมื่อโหลดค้างเกิน 6 วินาที */}
        {isLoadTimeout && (
          <div className="mt-4 flex flex-col gap-3 w-11/12 max-w-xs animate-in fade-in duration-500">
            <p className="text-rose-500 text-xs font-bold text-center mb-1">
              *หากโหลดค้างนาน ลองกดรีเฟรชหรือล็อกอินใหม่ครับ
            </p>
            <button 
              onClick={() => window.location.reload()} 
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-black active:scale-95 transition-all text-sm flex justify-center items-center gap-2 shadow-lg"
            >
              <RefreshCw size={16} /> รีเฟรชหน้าจอ
            </button>
            <button 
              onClick={async () => { 
                await supabase.auth.signOut({ scope: "local" }); 
                window.location.href = '/login'; 
              }} 
              className="w-full py-3.5 bg-white hover:bg-slate-50 text-rose-600 border border-rose-200 rounded-2xl font-black active:scale-95 transition-all text-sm flex justify-center items-center gap-2 shadow-sm"
            >
              <LogOut size={16} /> ล็อกอินใหม่อีกครั้ง
            </button>
          </div>
        )}
      </div>
    );

  if (!isCheckingAuth && !myBranchId && currentUserRole !== 'superadmin' && currentUserRole !== 'admin') {
    return (
      <div className="h-dvh bg-slate-50 flex flex-col items-center justify-center p-6 text-center text-slate-800">
        <div className="w-24 h-24 bg-amber-100 rounded-full flex items-center justify-center mb-6 shadow-lg border border-amber-200 animate-pulse">
          <Store size={40} className="text-amber-500" />
        </div>
        <h1 className="text-2xl font-black mb-3 tracking-tight">รอการอนุมัติ / จัดสรรสาขา</h1>
        <p className="text-slate-500 text-sm mb-8 max-w-xs leading-relaxed font-medium">
          บัญชีของคุณกำลังรอให้แอดมินอนุมัติสิทธิ์ หรือจัดสรรสาขาให้ก่อนเริ่มรับงานครับ 🛵
        </p>
        <div className="flex gap-4">
          <button onClick={() => window.location.reload()} className="px-6 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-black rounded-xl shadow-lg active:scale-95 transition-all text-sm uppercase tracking-wide">
            รีเฟรชหน้าจอ
          </button>
          <button onClick={() => handleLogout()} className="px-6 py-3.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-black rounded-xl active:scale-95 transition-all text-sm uppercase tracking-wide">
            ออกจากระบบ
          </button>
        </div>
      </div>
    );
  }

  if (gpsEnabled === false && currentUserRole !== 'superadmin' && currentUserRole !== 'admin') {
    return (
      <div className="h-dvh bg-slate-50 flex flex-col items-center justify-center p-6 text-center relative overflow-hidden text-slate-800" style={{ zIndex: 50 }}>
        <div className="relative z-10 bg-white p-6 rounded-3xl border border-slate-200 shadow-2xl max-w-sm w-full animate-in zoom-in duration-500">
          <div className="w-20 h-20 bg-rose-50 border border-rose-100 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg" style={{ animation: "bounce 3s ease-in-out infinite" }}>
            <MapPinned size={32} className="text-rose-500" />
          </div>
          <h1 className="text-xl font-black mb-2">ระบบต้องการตำแหน่ง</h1>
          <p className="text-slate-500 font-medium mb-6 text-xs">{locationError || "กรุณาเปิด GPS เพื่อเข้าใช้งานแอปไรเดอร์"}</p>
          <button onClick={() => window.location.reload()} className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl active:scale-95 transition-all shadow-md">
            รีเฟรชหน้าจอ
          </button>
        </div>
      </div>
    );
  }

  if (showDashboard) {
    return (
      <DashboardView
        riderName={riderName}
        onBack={() => setShowDashboard(false)}
        activeOrdersCount={activeOrders.length}
        allCompletedOrders={completedOrders}
        businessDayStart={businessDayStart}
      />
    );
  }

  const riderInitial = riderName.charAt(0) || "?";
  const checkInTime = activeAttendance
    ? new Date(activeAttendance.check_in).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })
    : null;
  const myBranchName = branches.find((b) => b.id === myBranchId)?.name;
  const roleLabel =
    currentUserRole === "rider" ? "ไรเดอร์"
    : currentUserRole === "admin" ? "แอดมิน"
    : currentUserRole === "superadmin" ? "ซูเปอร์แอดมิน"
    : currentUserRole;
  const historyByBranch = branches
    .map((b) => ({ id: b.id, name: b.name, count: shiftCompletedOrders.filter((o) => o.branch_id === b.id).length }))
    .filter((b) => b.count > 0);

  return (
    <div className="h-dvh bg-slate-100 text-slate-900 font-sans flex flex-col overflow-hidden">

      {/* Header */}
      <header className="shrink-0 bg-white border-b border-slate-200 px-3 pt-2 pb-2 flex flex-col gap-2 z-30">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsMenuOpen(true)}
            aria-label="เปิดเมนู"
            className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
          >
            <Menu size={22} className="text-slate-800" />
          </button>
          <div className="w-9 h-9 rounded-full bg-blue-700 text-white flex items-center justify-center font-bold text-base shrink-0">
            {riderInitial}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[1.0625rem] font-bold leading-tight truncate">สวัสดี, {riderName}</div>
            <div className="text-[0.8125rem] font-semibold flex items-center gap-1.5">
              {myLocation ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-emerald-800 truncate">GPS พร้อม{checkInTime ? ` · เข้างาน ${checkInTime}` : ""}</span>
                </>
              ) : (
                <span className="text-amber-700">กำลังหาสัญญาณ GPS...</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRiderMap(true)}
            aria-label="พิกัดเพื่อนไรเดอร์"
            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
          >
            <MapIcon size={22} className="text-slate-800" />
          </button>
        </div>

        {/* ช่องค้นหาสถานที่ */}
        <div className="relative">
          <label className="flex items-center gap-2 h-10 px-3 bg-slate-100 rounded-xl text-slate-600 focus-within:ring-2 focus-within:ring-blue-600 focus-within:bg-white transition">
            <Search size={20} className="shrink-0" />
            <span className="sr-only">ค้นหาสถานที่</span>
            <input
              type="text"
              placeholder="ค้นหาที่อยู่ เลขบ้าน หมู่บ้าน"
              className="flex-1 min-w-0 bg-transparent border-none outline-none text-[0.9375rem] text-slate-900 placeholder-slate-500"
              value={locationSearchQuery}
              onChange={(e) => handleLocationSearch(e.target.value)}
              onFocus={() => { if (unifiedResults.length > 0) setShowSuggestions(true); }}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
            />
            {locationSearchQuery && (
              <button
                type="button"
                aria-label="ล้างคำค้นหา"
                onClick={() => { setLocationSearchQuery(""); setUnifiedResults([]); setShowSuggestions(false); }}
                className="w-8 h-8 -mr-1.5 rounded-full flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-slate-200 transition cursor-pointer"
              >
                <X size={16} strokeWidth={2.5} />
              </button>
            )}
          </label>

          {showSuggestions && unifiedResults.length > 0 && (
            <ul className="absolute left-0 right-0 top-full mt-2 max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl divide-y divide-slate-100 z-50 thin-scrollbar">
              {unifiedResults.map((item, idx) => (
                <li
                  key={idx}
                  className="p-3 hover:bg-slate-50 cursor-pointer transition-colors active:bg-slate-100"
                  onClick={() => selectUnifiedResult(item)}
                >
                  <div className="flex items-center">
                    {item.type === "store" ? (
                      <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center mr-3 shrink-0"><Store size={16} className="text-blue-600" /></div>
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-rose-50 flex items-center justify-center mr-3 shrink-0"><MapPin size={16} className="text-rose-600" /></div>
                    )}
                    <div className="flex-1 min-w-0 pr-2">
                      <div className="font-bold text-slate-900 text-sm truncate">{item.name}</div>
                      <div className="text-xs text-slate-600 truncate mt-0.5">{item.address}</div>
                    </div>
                    {item.distanceText && (
                      <div className="shrink-0 text-xs font-bold text-blue-700 bg-blue-50 px-2 py-1 rounded-lg">
                        {item.distanceText}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      {hasLateRiderOrder && (
        <div role="alert" className="shrink-0 mx-3 mt-2 bg-rose-800 text-white rounded-xl px-3 py-2 flex items-center gap-2.5 shadow-lg shadow-rose-800/30 animate-in slide-in-from-top-5 duration-300 z-20">
          <AlertTriangle size={22} className="shrink-0 animate-wiggle" />
          <div>
            <div className="text-[0.9375rem] font-bold leading-tight">มีออเดอร์เกินเวลา {lateRiderOrders.length} งาน</div>
            <div className="text-[0.8125rem] opacity-90">รีบนำส่งลูกค้าก่อนนะครับ</div>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 w-full max-w-5xl mx-auto overflow-hidden flex flex-col relative">

        {activeTab === "available" && (
          <div className="flex-1 min-h-0 flex flex-col w-full pt-2 pb-19 gap-2">
            <div className="flex items-center justify-between gap-2 px-3.5 shrink-0">
              <h2 className="text-xl font-extrabold">
                งานว่าง <span className="text-blue-700">{availableOrders.length}</span>
              </h2>
              <div className="flex items-center gap-1.5 text-[0.8125rem] font-semibold text-slate-700">
                <span className="bg-white rounded-md px-2 py-0.5">ในมือ <b className="tabular-nums">{activeOrders.length}/{orderLimit}</b></span>
                <span className="bg-white rounded-md px-2 py-0.5">ส่งแล้ว <b className="tabular-nums">{shiftCompletedOrders.length}</b></span>
              </div>
            </div>

            {/* บังคับตอกบัตรก่อนเห็นงานว่าง (แอดมินดูได้เลย) */}
            {!activeAttendance && currentUserRole !== "admin" && currentUserRole !== "superadmin" ? (
              <div className="mx-3 flex-1 bg-white rounded-3xl flex flex-col items-center justify-center text-center p-8 animate-in zoom-in duration-300">
                <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mb-5">
                  <Camera size={36} className="text-rose-600" />
                </div>
                <h3 className="font-extrabold mb-1.5 text-xl">ยังไม่ได้ตอกบัตรเข้างาน</h3>
                <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                  ถ่ายรูปเซลฟี่เพื่อเข้างานก่อน<br />จึงจะเห็นและรับงานว่างได้ครับ
                </p>
                <button
                  onClick={() => handleOpenAttendanceCamera("in")}
                  className="w-full max-w-xs h-13 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold text-base active:scale-95 transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <Camera size={20} /> ตอกบัตรเข้างาน
                </button>
              </div>
            ) : availableOrders.length === 0 ? (
              <div className="mx-3 flex-1 bg-white rounded-3xl flex flex-col items-center justify-center text-center p-6">
                <div className="mb-3">
                  <CoffeeRider />
                </div>
                <p className="font-bold mb-1 text-base">ยังไม่มีงานเข้ามา</p>
                <p className="text-sm text-slate-600">พักจิบกาแฟรอแป๊บนึงนะครับ</p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex gap-2 overflow-x-auto overflow-y-hidden snap-x snap-mandatory hide-scrollbar px-3 pb-1 items-stretch">
                {availableOrders.map((order, index) => {
                  const branch = branches.find((b) => b.id === order.branch_id);
                  return renderCard(order, index, branch);
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "jobs" && (
          <div className="flex-1 min-h-0 flex flex-col w-full pt-2 pb-19 gap-2 animate-in fade-in duration-500">
            <div className="flex items-center gap-2 px-3.5 shrink-0">
              <h2 className="flex-1 text-xl font-extrabold">
                งานของฉัน <span className="text-[0.8125rem] text-slate-600 font-semibold">ถืออยู่ {activeOrders.length}/{orderLimit}</span>
              </h2>
              {orderLimit <= 6 && (
                <div className="flex gap-1" aria-hidden="true">
                  {Array.from({ length: orderLimit }).map((_, i) => (
                    <span key={i} className={`w-4 h-1.5 rounded-full ${i < activeOrders.length ? "bg-blue-700" : "bg-slate-300"}`} />
                  ))}
                </div>
              )}
            </div>

            {activeOrders.length === 0 ? (
              <div className="mx-3 flex-1 bg-white rounded-3xl flex flex-col items-center justify-center text-center p-6">
                <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-4">
                  <CheckCircle2 size={36} className="text-emerald-600" />
                </div>
                <p className="font-bold mb-1 text-base">ไม่มีงานค้างในมือ</p>
                <p className="text-sm text-slate-600">ไปที่ &quot;งานว่าง&quot; เพื่อรับงานต่อ</p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex gap-2 overflow-x-auto overflow-y-hidden snap-x snap-mandatory hide-scrollbar px-3 pb-1 items-stretch">
                {activeOrders.map((order, index) => {
                  const branch = branches.find((b) => b.id === order.branch_id);
                  return renderCard(order, index, branch);
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain hide-scrollbar pb-24 pt-2 px-3 w-full mx-auto max-w-2xl animate-in fade-in duration-500 space-y-2.5">
            <div>
              <h2 className="text-xl font-extrabold">ประวัติรอบวันนี้</h2>
              <p className="text-[0.8125rem] text-slate-600 font-medium">
                นับตั้งแต่ตัดรอบ {String(cutOff.h).padStart(2, "0")}:{String(cutOff.m).padStart(2, "0")} น.
              </p>
            </div>

            <section aria-label="สรุปวันนี้" className="bg-blue-700 text-white rounded-2xl p-3.5 flex flex-col gap-2.5">
              <div className="flex items-baseline gap-2">
                <span className="text-[2.75rem] font-extrabold leading-none tabular-nums">{shiftCompletedOrders.length}</span>
                <span className="text-[1.0625rem] font-semibold">งานที่ส่งสำเร็จ</span>
              </div>
              {historyByBranch.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  {historyByBranch.map((b) => (
                    <div key={b.id} className="bg-white/15 rounded-lg px-2.5 py-1.5 flex flex-col">
                      <span className="text-xs font-semibold truncate">{b.name}</span>
                      <span className="text-xl font-extrabold">{b.count} งาน</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {shiftCompletedOrders.length === 0 ? (
              <div className="text-center py-14 bg-white rounded-3xl">
                <History size={40} className="mx-auto mb-3 text-slate-300" />
                <p className="text-slate-600 font-bold text-base">ยังไม่มีงานที่สำเร็จ</p>
              </div>
            ) : (
              <>
                <h3 className="text-[1.0625rem] font-extrabold pt-1 px-0.5">รายการล่าสุด</h3>
                <ul className="bg-white rounded-2xl overflow-hidden divide-y divide-slate-100">
                  {shiftCompletedOrders.map((order, idx) => {
                    const branch = branches.find((b) => b.id === order.branch_id);
                    const isMainBranch = branch?.id === branches[0]?.id;
                    return (
                      <li key={order.id} className="animate-in slide-in-from-bottom-2" style={{ animationDelay: `${idx * 30}ms`, animationFillMode: "both" }}>
                        <button
                          type="button"
                          onClick={() => { setSelectedViewOrder(order); setShowContactInfo(false); }}
                          className="w-full min-h-14 px-3.5 py-2 flex items-center gap-3 text-left hover:bg-slate-50 active:bg-slate-100 transition cursor-pointer"
                        >
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isMainBranch ? "bg-red-600" : "bg-blue-900"}`} aria-hidden="true" />
                          <span className="flex-1 min-w-0">
                            <span className="block text-[1.0625rem] font-bold">{order.order_number}</span>
                            <span className="block text-[0.8125rem] text-slate-600 truncate">
                              {order.job_type}{branch?.name ? ` · ${branch.name}` : ""}
                            </span>
                          </span>
                          <span className="flex flex-col items-end">
                            <span className="text-[0.9375rem] font-bold tabular-nums">
                              {order.end_time ? new Date(order.end_time).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : "-"}
                            </span>
                            <span className="text-xs font-bold text-emerald-700">สำเร็จ</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      {/* แถบเมนูล่าง */}
      <nav aria-label="เมนูหลัก" className="fixed bottom-2 left-1/2 -translate-x-1/2 w-[calc(100%-16px)] max-w-md z-40 bg-white rounded-2xl shadow-[0_6px_20px_rgba(17,24,39,0.12)] p-1 grid grid-cols-3 gap-1">
        <button
          type="button"
          aria-current={activeTab === "available" ? "page" : undefined}
          onClick={() => {
            setActiveTab("available");
            if (currentUser?.id) fetchOrdersAndBranches(currentUser.id);
          }}
          className={`relative h-12 rounded-xl flex flex-col items-center justify-center transition cursor-pointer ${activeTab === "available" ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}
        >
          <Zap size={22} className={activeTab === "available" ? "fill-blue-700" : ""} />
          <span className={`text-[0.8125rem] ${activeTab === "available" ? "font-bold" : "font-semibold"}`}>งานว่าง</span>
          {availableOrders.length > 0 && (
            <span className="absolute top-0.5 right-[22%] min-w-4.5 h-4.5 px-1 rounded-full bg-red-600 text-white text-xs font-bold flex items-center justify-center">
              {availableOrders.length}
            </span>
          )}
        </button>
        <button
          key={jobsBump}
          type="button"
          aria-current={activeTab === "jobs" ? "page" : undefined}
          onClick={() => setActiveTab("jobs")}
          className={`${jobsBump > 0 ? "gl-tab-bump" : ""} relative h-12 rounded-xl flex flex-col items-center justify-center transition cursor-pointer ${activeTab === "jobs" ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}
        >
          <ClipboardList size={22} />
          <span className={`text-[0.8125rem] ${activeTab === "jobs" ? "font-bold" : "font-semibold"}`}>งานของฉัน</span>
          {activeOrders.length > 0 && (
            <span className={`${jobsBump > 0 ? "gl-badge-bump" : ""} absolute top-0.5 right-[18%] min-w-4.5 h-4.5 px-1 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center`}>
              {activeOrders.length}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-current={activeTab === "history" ? "page" : undefined}
          onClick={() => setActiveTab("history")}
          className={`relative h-12 rounded-xl flex flex-col items-center justify-center transition cursor-pointer ${activeTab === "history" ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}
        >
          <History size={22} />
          <span className={`text-[0.8125rem] ${activeTab === "history" ? "font-bold" : "font-semibold"}`}>ประวัติ</span>
        </button>
      </nav>

      {/* เมนูด้านข้าง */}
      {isMenuOpen && (
        <div className="fixed inset-0 flex" style={{ zIndex: 110 }}>
          <div className="fixed inset-0 bg-slate-900/55 animate-in fade-in duration-300" onClick={() => setIsMenuOpen(false)} />
          <aside aria-label="เมนูด้านข้าง" className="relative w-[81%] max-w-80 h-full bg-slate-50 rounded-r-[28px] shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-left duration-300 z-10">
            <div className="bg-white px-5 pt-6 pb-5 flex flex-col gap-4 border-b border-slate-200">
              <div className="flex items-start justify-between">
                <div className="w-15 h-15 rounded-[20px] bg-blue-700 text-white flex items-center justify-center text-[1.625rem] font-extrabold">
                  {riderInitial}
                </div>
                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  aria-label="ปิดเมนู"
                  className="w-11 h-11 rounded-[14px] bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center active:scale-90 transition cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
              <div>
                <div className="text-[1.375rem] font-extrabold leading-tight">{riderName}</div>
                <div className="text-sm text-slate-600 font-medium mt-1">
                  {roleLabel}{myBranchName ? ` · ${myBranchName}` : ""}
                </div>
              </div>

              {activeAttendance ? (
                <div className="bg-emerald-50 rounded-2xl py-3 pr-3 pl-3.5 flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5 text-[0.8125rem] font-bold text-emerald-800">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" /> เข้างานแล้ว
                    </div>
                    <div className="text-xl font-extrabold text-emerald-950 tabular-nums">{checkInTime} น.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setIsMenuOpen(false); setCameraAction("out"); setShowCameraModal(true); }}
                    className="h-11 px-4 rounded-xl bg-white text-rose-800 text-[0.9375rem] font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                  >
                    <LogOut size={18} /> ออกงาน
                  </button>
                </div>
              ) : (
                <div className="bg-slate-100 rounded-2xl py-3 pr-3 pl-3.5 flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5 text-[0.8125rem] font-bold text-slate-600">
                      <span className="w-2 h-2 rounded-full bg-slate-400" /> ยังไม่ได้เข้างาน
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setIsMenuOpen(false); setCameraAction("in"); setShowCameraModal(true); }}
                    className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[0.9375rem] font-bold flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
                  >
                    <Clock size={18} /> เข้างาน
                  </button>
                </div>
              )}
            </div>

            <nav aria-label="เมนู" className="flex-1 overflow-y-auto px-4 py-4.5 flex flex-col gap-4.5">
              {(currentUserRole === "admin" || currentUserRole === "superadmin") && (
                <div className="flex flex-col gap-2">
                  <span className="text-[0.8125rem] font-bold text-slate-600 px-1.5">แอดมิน</span>
                  <div className="bg-white rounded-[18px] overflow-hidden shadow-sm">
                    <DrawerItem href="/home" icon={<Store size={20} />} tint="bg-rose-100 text-rose-700" label="กลับหน้าเลือกสาขา" />
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <span className="text-[0.8125rem] font-bold text-slate-600 px-1.5">งานของฉัน</span>
                <div className="bg-white rounded-[18px] overflow-hidden shadow-sm divide-y divide-slate-100">
                  <DrawerItem
                    onClick={() => { setIsMenuOpen(false); setShowDashboard(true); }}
                    icon={<LayoutDashboard size={20} />}
                    tint="bg-blue-100 text-blue-700"
                    label="Dashboard ของฉัน"
                  />
                  <DrawerItem href="/schedule" icon={<Calendar size={20} />} tint="bg-teal-100 text-teal-700" label="ตารางงาน" />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[0.8125rem] font-bold text-slate-600 px-1.5">แผนที่</span>
                <div className="bg-white rounded-[18px] overflow-hidden shadow-sm divide-y divide-slate-100">
                  <DrawerItem
                    onClick={() => { setIsMenuOpen(false); setShowRiderMap(true); }}
                    icon={<MapIcon size={20} />}
                    tint="bg-emerald-100 text-emerald-700"
                    label="พิกัดเพื่อนไรเดอร์"
                    sub="ดูสดทุกสาขา"
                  />
                  <DrawerItem
                    href="/dorms"
                    icon={<MapPinned size={20} />}
                    tint="bg-indigo-100 text-indigo-700"
                    label="เพิ่มหมุดที่อยู่"
                    sub="ปักหมุดใหม่ หรืออัปเดตหมุดเดิม"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[0.8125rem] font-bold text-slate-600 px-1.5">ขนาดตัวอักษร</span>
                <div className="bg-white rounded-[18px] overflow-hidden shadow-sm">
                  <FontScalePicker app="rider" />
                </div>
              </div>
            </nav>

            <div className="px-4 pt-3.5 pb-5 border-t border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => { setIsMenuOpen(false); handleLogout(); }}
                className="w-full h-12.5 rounded-[14px] border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-base font-bold flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer"
              >
                <LogOut size={18} /> ออกจากระบบ
              </button>
            </div>
          </aside>
        </div>
      )}


      {/* ชวนติดตั้งแอปวันละครั้ง (เฉพาะไรเดอร์ที่เปิดผ่านเบราว์เซอร์) */}
      <InstallPwaPrompt enabled={currentUserRole === "rider"} />
      <DeliverySuccess show={showDeliveryDone} onDone={hideDeliveryDone} />
      <TakeJobToast orderNumber={takeToast} onDone={hideTakeToast} />

      {selectedViewOrder && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 animate-in fade-in duration-200 backdrop-blur-sm" style={{ zIndex: 200 }}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-300 border border-slate-100 flex flex-col" style={{ maxHeight: "85dvh" }}>
            <div className="bg-blue-600 p-5 flex justify-between items-center text-white shrink-0">
              <h3 className="font-black flex items-center text-base tracking-tight">
                <ClipboardList size={18} className="mr-2" /> รายละเอียดออเดอร์
              </h3>
              <button onClick={() => setSelectedViewOrder(null)} className="p-1.5 bg-black/10 hover:bg-black/20 rounded-full transition-all cursor-pointer active:scale-90 hover:rotate-90 duration-300">
                <X size={16} strokeWidth={3} className="text-white" />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto hide-scrollbar bg-slate-50/50">
              <div className="flex justify-between items-end border-b border-slate-200 pb-4">
                <div>
                  <div className="text-[0.75rem] font-black text-slate-400 mb-1 tracking-wider uppercase">เลขที่ออเดอร์</div>
                  <div className="text-2xl font-black text-slate-800 tracking-tighter">{selectedViewOrder.order_number}</div>
                </div>
                <div className="text-right mb-1">
                  <span className={`text-[0.75rem] font-black px-2.5 py-1 rounded-md border shadow-sm ${getRiderStatusDisplay(selectedViewOrder.status).color}`}>
                    {selectedViewOrder.status}
                  </span>
                </div>
              </div>

              {selectedViewOrder.has_drink && (
                <div className="flex items-center gap-2.5 bg-sky-50 text-sky-950 border-2 border-sky-300 rounded-[14px] px-3 py-2.5">
                  <span className="w-9 h-9 shrink-0 rounded-[10px] bg-sky-600 text-white flex items-center justify-center">
                    <CupSoda size={20} />
                  </span>
                  <span className="text-[1.0625rem] font-extrabold">ออเดอร์นี้มีน้ำ อย่าลืมหยิบ!</span>
                </div>
              )}

              {(currentUserRole === 'admin' || currentUserRole === 'superadmin') && (selectedViewOrder as RiderOrder & { contact_link?: string }).contact_link && (
                <div className="space-y-2">
                  <div className="text-[0.75rem] font-black text-blue-600 uppercase tracking-wider flex items-center">
                    <Lock size={12} className="mr-1.5" /> ช่องทางติดต่อลูกค้า (ลับ)
                  </div>
                  
                  {(() => {
                    const isRevealed = currentUserRole === 'superadmin' || isEmergencyMode || showContactInfo;
                    return (
                      <div className={`p-3 rounded-xl border flex justify-between items-center shadow-sm ${isEmergencyMode ? "bg-rose-50 border-rose-200" : "bg-white border-blue-100"}`}>
                        {isRevealed ? (
                          <a href={(selectedViewOrder as RiderOrder & { contact_link?: string }).contact_link!.startsWith('http') ? (selectedViewOrder as RiderOrder & { contact_link?: string }).contact_link : `https://${(selectedViewOrder as RiderOrder & { contact_link?: string }).contact_link}`} target="_blank" rel="noreferrer" className="text-blue-600 font-bold text-xs underline break-all">
                            {(selectedViewOrder as RiderOrder & { contact_link?: string }).contact_link}
                          </a>
                        ) : (
                          <div className="text-xs text-slate-300 blur-sm select-none font-black tracking-widest">
                            https://facebook.com/hidden-data...
                          </div>
                        )}
                        {!isRevealed && (
                          <button onClick={() => { const pin = window.prompt("กรุณาใส่รหัส PIN (ค่าเริ่มต้น: 9999):"); if (pin === "9999") setShowContactInfo(true); else if (pin) alert("รหัสผ่านไม่ถูกต้อง ❌"); }} className="ml-3 px-3 py-1.5 bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-500 hover:text-white rounded-lg text-[0.75rem] font-black transition-colors shrink-0 shadow-sm cursor-pointer">
                            ปลดล็อก
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {selectedViewOrder.address && (
                <div className="space-y-2">
                  <div className="text-[0.75rem] font-black text-slate-500 uppercase tracking-wider">สถานที่จัดส่ง</div>
                  <div className="flex items-start text-xs text-red-700 bg-red-50 p-4 rounded-xl border border-red-100 font-bold shadow-inner">
                    <MapIcon size={16} className="mr-2 mt-0.5 text-red-500 shrink-0" />
                    <span className="leading-relaxed break-all">
                      {selectedViewOrder.address.startsWith("http") || selectedViewOrder.address.includes("maps.") ? (
                        <a href={selectedViewOrder.address} target="_blank" rel="noreferrer" className="text-blue-600 underline">เปิดลิงก์แผนที่</a>
                      ) : (
                        selectedViewOrder.address
                      )}
                    </span>
                  </div>
                </div>
              )}

              {selectedViewOrder.menu && (
                <div className="space-y-2">
                  <div className="text-[0.75rem] font-black text-slate-500 uppercase tracking-wider">รายการที่สั่ง</div>
                  <div className="p-4 bg-white rounded-xl border border-slate-200 text-base sm:text-lg text-slate-700 font-bold whitespace-pre-line leading-relaxed shadow-sm">
                    {selectedViewOrder.menu}
                  </div>
                </div>
              )}

              {selectedViewOrder.details && (
                <div className="space-y-2">
                  <div className="text-[0.75rem] font-black text-slate-500 uppercase tracking-wider">หมายเหตุ (Note)</div>
                  <div className="p-4 bg-amber-50 rounded-xl border border-amber-100 text-base sm:text-lg text-amber-800 font-medium whitespace-pre-line leading-relaxed shadow-inner">
                    {selectedViewOrder.details}
                  </div>
                </div>
              )}

              {selectedViewOrder.image_url && (
                <div className="space-y-2">
                  <div className="text-[0.75rem] font-black text-slate-500 uppercase tracking-wider flex items-center">
                    <ImageIcon size={12} className="mr-1.5" /> รูปภาพแนบ
                  </div>
                  <div className="flex flex-col gap-2">
                    {selectedViewOrder.image_url.split(",").filter(Boolean).map((url, i) => (
                      <div key={i} onClick={() => setImageGallery({ urls: selectedViewOrder.image_url!.split(",").filter(Boolean), startIndex: i })} className="relative w-full h-48 rounded-xl overflow-hidden border border-slate-200 cursor-pointer hover:shadow-lg transition-all bg-slate-100">
                        <Image src={mediaUrl(url)} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-contain" alt={`Detail ${i}`} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs shadow-sm">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">ประเภทงาน:</span>
                  <span className="font-black text-slate-700 uppercase px-2.5 py-1 bg-slate-100 rounded-md shadow-sm border border-slate-200">{selectedViewOrder.job_type}</span>
                </div>
                {selectedViewOrder.payment_method !== "โอน" && (
                  <div className="flex justify-between items-center pt-2.5 border-t border-slate-100">
                    <span className="text-slate-500 font-medium">ยอดเรียกเก็บ:</span>
                    <span className="font-black text-blue-600 text-lg">฿{selectedViewOrder.total_price}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">การชำระเงิน:</span>
                  <span className={`font-black text-[0.75rem] uppercase px-2 py-1 rounded border ${selectedViewOrder.payment_method === "โอน" ? "bg-blue-50 border-blue-200 text-blue-600" : "bg-emerald-50 border-emerald-200 text-emerald-600"}`}>
                    {selectedViewOrder.payment_method || "เงินสด"}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 pt-0 shrink-0 bg-slate-50 mt-2">
              <button onClick={() => setSelectedViewOrder(null)} className="w-full py-3.5 bg-slate-800 text-white hover:bg-slate-700 font-black rounded-xl transition-all cursor-pointer shadow-lg active:scale-95 text-xs uppercase tracking-widest">
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 ปรับปรุง: Modal ดูรูปเต็มจอและ Gallery แผนที่กลับมาสมบูรณ์ 100% */}
      {imageGallery && (
        <div 
          className="fixed inset-0 z-300 bg-black/95 backdrop-blur-xl flex flex-col animate-in fade-in duration-200" 
          onClick={() => { setImageGallery(null); setImgScale(1); }}
        >
          <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-center z-50 text-white pointer-events-none">
            <span className="font-bold text-[0.75rem] bg-white/10 backdrop-blur-md px-2.5 py-1 rounded-full shadow-sm border border-white/10">แตะเพื่อซูม / ปัดซ้ายขวา</span>
            <button type="button" onClick={() => { setImageGallery(null); setImgScale(1); }} className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors active:scale-90 pointer-events-auto cursor-pointer">
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>

          {imageGallery.urls.length > 1 && (
            <>
              <button onClick={(e) => { e.stopPropagation(); scrollGallery("left"); }} className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 bg-white/10 hover:bg-white/20 rounded-full text-white z-50 transition-all cursor-pointer hidden md:block">
                <ChevronLeft size={20} />
              </button>
              <button onClick={(e) => { e.stopPropagation(); scrollGallery("right"); }} className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 bg-white/10 hover:bg-white/20 rounded-full text-white z-50 transition-all cursor-pointer hidden md:block">
                <ChevronRight size={20} />
              </button>
            </>
          )}

          <div ref={galleryRef} className="flex-1 w-full h-full flex overflow-x-auto snap-x snap-mandatory hide-scrollbar">
            {imageGallery.urls.map((url, i) => (
              <div 
                key={i} 
                className="w-full h-full shrink-0 snap-center flex overflow-auto relative p-2" 
                onClick={(e) => e.stopPropagation()}
              >
                {/* 🌟 ให้อิสระในการเลื่อน (Scroll) เมื่อซูมภาพแล้ว */}
                <div className={`m-auto flex ${imgScale > 1 ? "items-start justify-start" : "items-center justify-center w-full h-full"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mediaUrl(url)}
                    className={`transition-all duration-300 origin-center rounded-lg shadow-2xl ${imgScale > 1 ? "cursor-zoom-out" : "cursor-zoom-in"}`}
                    style={{ 
                      width: imgScale > 1 ? `${imgScale * 100}%` : "100%", 
                      height: imgScale > 1 ? "auto" : "100%", 
                      objectFit: "contain", 
                      maxWidth: imgScale > 1 ? "none" : "100%",
                      maxHeight: imgScale > 1 ? "none" : "100%"
                    }}
                    onClick={(e) => { 
                      e.stopPropagation(); 
                      setImgScale((prev) => (prev === 1 ? 2.5 : 1)); 
                    }}
                    alt={`Gallery ${i}`}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2 flex items-center gap-5 bg-slate-800/80 px-5 py-2.5 rounded-full backdrop-blur-md border border-slate-700 shadow-2xl z-50" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setImgScale((prev) => Math.max(1, prev - 0.5))} className={`p-1.5 rounded-full transition-all cursor-pointer ${imgScale <= 1 ? "text-slate-600 cursor-not-allowed" : "text-slate-300 hover:text-white hover:bg-slate-700"}`} disabled={imgScale <= 1}>
              <ZoomOut size={20} />
            </button>
            <span className="text-white font-black text-xs w-10 text-center">{Math.round(imgScale * 100)}%</span>
            <button onClick={() => setImgScale((prev) => Math.min(4, prev + 0.25))} className={`p-1.5 rounded-full transition-all cursor-pointer ${imgScale >= 4 ? "text-slate-600 cursor-not-allowed" : "text-slate-300 hover:text-white hover:bg-slate-700"}`} disabled={imgScale >= 4}>
              <ZoomIn size={20} />
            </button>
          </div>
        </div>
      )}

      {showRiderMap && (
        <RiderLiveMapModal
          isLoaded={isLoaded}
          center={shopLocation}
          now={currentTime}
          onClose={() => setShowRiderMap(false)}
          shopLocation={shopLocation}
          currentUserId={currentUser?.id}
        />
      )}

      <style jsx global>{`
        .gl-fly { animation: gl-fly 0.55s 0.5s cubic-bezier(0.55, 0, 0.75, 0.2) both; transform-origin: 50% 100%; }
        @keyframes gl-fly { from { transform: translateY(0) scale(1); opacity: 1; } to { transform: translateY(55vh) scale(0.12); opacity: 0; } }
        .gl-btn-ok { animation: gl-btn-ok 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
        @keyframes gl-btn-ok { from { transform: scale(0.7); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        .gl-tab-bump { animation: gl-tab-bump 0.5s ease both; }
        @keyframes gl-tab-bump { 0% { transform: translateY(0); } 40% { transform: translateY(-6px); } 100% { transform: translateY(0); } }
        .gl-badge-bump { animation: gl-badge-bump 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
        @keyframes gl-badge-bump { 0% { transform: scale(1); } 50% { transform: scale(1.6); } 100% { transform: scale(1); } }
        @media (prefers-reduced-motion: reduce) {
          .gl-fly { animation: gl-fade-out 0.3s 0.6s both; }
          .gl-btn-ok, .gl-tab-bump, .gl-badge-bump { animation: none; }
        }
        @keyframes gl-fade-out { to { opacity: 0; } }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .touch-pinch-zoom { touch-action: pinch-zoom; }

        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-2px) rotate(-1deg); }
          50% { transform: translateX(2px) rotate(1deg); }
          75% { transform: translateX(-2px) rotate(-1deg); }
        }

        @keyframes wiggle {
          0%, 100% { transform: rotate(-5deg); }
          50% { transform: rotate(5deg); }
        }
        .animate-shake { animation: shake 0.5s ease-in-out infinite; }
        .animate-wiggle { animation: wiggle 1s ease-in-out infinite; }

        @keyframes border-blink {
          0%, 100% {
            box-shadow: 0 0 0 4px rgba(244, 63, 94, 0.1), 0 0 20px rgba(244, 63, 94, 0.1);
          }
          50% {
            box-shadow: 0 0 0 4px rgba(244, 63, 94, 1), 0 0 20px rgba(244, 63, 94, 0.8);
          }
        }
        .animate-border-blink {
          animation: border-blink 0.5s ease-in-out infinite;
        }

        @keyframes bike-bounce {
          0%, 100% { transform: translateY(0) rotate(-2deg); }
          50% { transform: translateY(-8px) rotate(2deg); }
        }
        .animate-bike-bounce { animation: bike-bounce 0.5s ease-in-out infinite; }

        @keyframes dash-lines {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .animate-dash-lines {
          background-image: linear-gradient(90deg, #94a3b8 0%, #94a3b8 40%, transparent 40%, transparent 100%);
          background-size: 40px 100%;
          animation: dash-lines 0.4s linear infinite;
        }
      `}</style>

      {/* 🌟 ดึง Camera Modal แบบแยกไฟล์มาใช้งาน */}
      <AttendanceCameraModal 
        isOpen={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        action={cameraAction}
        userId={currentUser?.id || ""} // 🌟 เติม ?. และ || "" ป้องกัน error
        userRole={currentUserRole}
        activeAttendance={activeAttendance}
        onSuccess={(newData) => setActiveAttendance(newData)}
      />
    </div>
  );
}

// 🌟 Helper Functions
function canAction(order: RiderOrder) {
  return order.status === "รับงาน";
}

function getActionBtnLabel(order: RiderOrder) {
  return order.status === "รับงาน" ? "ส่งลูกค้าสำเร็จ" : "รอครัวทำอาหาร...";
}

function DrawerItem({ icon, tint, label, sub, onClick, href }: {
  icon: ReactNode;
  tint: string;
  label: string;
  sub?: string;
  onClick?: () => void;
  href?: string;
}) {
  const inner = (
    <>
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}>{icon}</span>
      <span className="flex-1 min-w-0 text-left">
        <span className="block text-base font-semibold text-slate-900">{label}</span>
        {sub && <span className="block text-[0.8125rem] text-slate-600 leading-snug">{sub}</span>}
      </span>
      <ChevronRight size={18} className="text-slate-400 shrink-0" />
    </>
  );
  const cls = "w-full min-h-15 px-3.5 py-2 flex items-center gap-3 hover:bg-slate-50 active:bg-slate-100 transition cursor-pointer";
  return href ? (
    <Link href={href} prefetch={false} className={cls}>{inner}</Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>{inner}</button>
  );
}
