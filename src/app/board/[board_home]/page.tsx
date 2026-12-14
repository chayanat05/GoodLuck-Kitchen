// board_home
"use client";
import { useState, useEffect, useRef, useMemo, useCallback, use } from "react";
import Link from "next/link";
import AppStockPanel from "@/components/appAdmin/AppStockPanel";
import OrderCard, { Order } from "@/components/OrderCard";
import SharedGallery from "@/components/SharedGallery";
import { FontScalePicker } from "@/components/fontScale/FontScale";
import { User as SupabaseUser } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { mediaUrl } from "@/lib/media";
import { uploadMedia } from "@/lib/mediaUpload";
import {
  X,
  ClipboardCheck,
  ImagePlus,
  MapPin as MapIcon,
  LogOut,
  Menu,
  LayoutDashboard,
  Search,
  Store,
  Sun,
  Volume2,
  Shrink,
  Expand,
  Map as MapViewIcon,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Image as ImageIcon,
  PlayCircle,
  ChefHat,
  Settings,
  ArrowRightLeft,
  Lock,
  ClipboardList,
  MapPin,
  Plus,
  Minus,
  Utensils,
  Calendar,
  Calculator,
  History,
  Trash2,
  Camera,
  Users,
  UserX,
  UserPlus,
  Loader2,
  Clock,
  Globe,
  RefreshCw,
  Banknote,
  Smartphone,
  ReceiptText,
} from "lucide-react";

import { useJsApiLoader } from '@react-google-maps/api';
import { toast } from 'sonner';
import Image from 'next/image';
import Swal from 'sweetalert2';
import { CupSoda } from "lucide-react";
import { detectDrink } from "@/lib/drink";
import { useDrinkWords } from "@/hooks/useDrinkWords";

import OrderDraftTray from "@/components/board/OrderDraftTray";
import { deleteDraft, hasFormContent, loadDrafts, saveDraft, type OrderDraft, type OrderFormData } from "@/lib/orderDrafts";
import { acknowledgeOrderEdit, findOrderEdits, type OrderEdit } from "@/lib/orderEdits";
import AttendanceCameraModal from "@/components/AttendanceCameraModal";
import RiderLiveMapModal from "@/components/RiderLiveMapModal";

export default function BranchBoardPage({ params }: { params: Promise<{ board_home: string }> }) {
  const resolvedParams = use(params);
  const branchSlug = resolvedParams.board_home;

  const SHOP_LAT = 16.24813;
  const SHOP_LNG = 103.242206;
  const NEW_ORDER_SOUND_URL = "/audio-shop.mp3"; // เสียงแจ้งเตือนออเดอร์ใหม่
  const EDIT_ORDER_SOUND_URL = "/editorder.mp3"; // เสียงแจ้งเตือนออเดอร์แก้ไข
  // Removed: const NOTIFICATION_SOUND_URL = "/audio-shop.mp3";

  // --- Type Interfaces ---

  // --- Type Interfaces ---
  interface SavedLocation { id: string; name: string; lat: number; lng: number; address?: string; }
  interface BranchMenu { id: string; menu_name: string; price: number; branch_id: string; }
  interface ContactSource { id: string; name: string; branch_id: string; }
  interface UnifiedSearchResult { type: string; name: string; address?: string; lat?: number; lng?: number; distanceText?: string; menu_name?: string; price?: number; place_id?: string; }
  
  interface ActiveAttendance {
    id: string;
    check_in: string;
    check_out: string | null;
  }

  interface WakeLockSentinel extends EventTarget {
    released: boolean;
    type: 'screen';
    release(): Promise<void>;
  }
  interface NavigatorWithWakeLock {
    wakeLock: {
      request(type: 'screen'): Promise<WakeLockSentinel>;
    };
  }

  interface Branch {
    id: string;
    name: string;
    lat: number;
    lng: number;
  }

  interface RiderProfile {
    id: string;
    username: string;
  }

  const [orders, setOrders] = useState<Order[]>([]);
  const [halfPriceOrdersTotal, setHalfPriceOrdersTotal] = useState<number>(0);
  const [halfPriceOrdersPending, setHalfPriceOrdersPending] = useState<number>(0);
  const [allBranchesTodaysTotal, setAllBranchesTodaysTotal] = useState<number>(0);
  const [currentBranchId, setCurrentBranchId] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  // 🌟 เพิ่ม State จับเวลาโหลดค้าง (ถ้าเกิน 6 วินาทีให้โชว์ปุ่มทางออกฉุกเฉิน)
  const [isLoadTimeout, setIsLoadTimeout] = useState(false);
  
  useEffect(() => {
    const timer = setTimeout(() => setIsLoadTimeout(true), 6000); // 6 วินาที
    return () => clearTimeout(timer);
  }, []);

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null);
  const [adminName, setAdminName] = useState<string>("กำลังโหลด...");
  const [currentUserRole, setCurrentUserRole] = useState<string>("kitchen");
  const [allBranchMenus, setAllBranchMenus] = useState<BranchMenu[]>([]);
  const [contactSources, setContactSources] = useState<ContactSource[]>([]);
  
  // Rider Assignment Modal State
  const [riderModalOrder, setRiderModalOrder] = useState<Order | null>(null);
  const [availableRiders, setAvailableRiders] = useState<RiderProfile[]>([]);
  const [isRiderModalLoading, setIsRiderModalLoading] = useState(false);
  const [riderModalSearch, setRiderModalSearch] = useState("");

  const [isEmergencyMode, setIsEmergencyMode] = useState<boolean>(false);
  const [bgColor, setBgColor] = useState<string>("#1e293b");
  const [bgImage, setBgImage] = useState<string>("");
  const [bgOption, setBgOption] = useState<"cover" | "contain" | "repeat">("cover");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [isCompact, setIsCompact] = useState<boolean>(false);
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedViewOrder, setSelectedViewOrder] = useState<Order | null>(null);
  const [statusModal, setStatusModal] = useState<{ isOpen: boolean; order: Order | null }>({ isOpen: false, order: null });
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const [showContactInfo, setShowContactInfo] = useState<boolean>(false);
  const [imageGallery, setImageGallery] = useState<{ urls: string[]; startIndex: number } | null>(null);
  const [imgScale, setImgScale] = useState<number>(1);
  const [unifiedResults, setUnifiedResults] = useState<UnifiedSearchResult[]>([]);
  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const newOrderAudioRef = useRef<HTMLAudioElement | null>(null);
  const editOrderAudioRef = useRef<HTMLAudioElement | null>(null);
  // 🔔 สถานะเสียง/การเชื่อมต่อ — ใช้โชว์ป้ายมุมขวาล่าง ให้พนักงานรู้ว่าบอร์ดยังรับออเดอร์อยู่จริง
  const [audioReady, setAudioReady] = useState(false);
  const audioReadyRef = useRef(false);
  const [realtimeOk, setRealtimeOk] = useState(true);
  const [reconnectKey, setReconnectKey] = useState(0); // เพิ่มค่า = สร้าง channel ใหม่ทั้งชุด
  const orderChannelStatusRef = useRef<string>("");
  // id ออเดอร์ → เมนู ของรอบที่แล้ว ใช้เทียบหาออเดอร์ใหม่/แก้เมนู (null = ยังไม่เคยโหลด ไม่ต้องดัง)
  const knownOrdersRef = useRef<Map<string, string> | null>(null);
  const fetchSeqRef = useRef(0);
  // ✏️ ออเดอร์ที่ถูกแก้และเครื่องนี้ยังไม่กดรับทราบ (id → สิ่งที่เปลี่ยน)
  const [orderEdits, setOrderEdits] = useState<Record<string, OrderEdit>>({});


  // State for Attendance System & Location
  const [activeAttendance, setActiveAttendance] = useState<ActiveAttendance | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraAction, setCameraAction] = useState<'in' | 'out'>('in');
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [locationError, setLocationError] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [gpsEnabled, setGpsEnabled] = useState<boolean | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [branches, setBranches] = useState<Branch[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const lastGpsUpdateRef = useRef<number>(0);


  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [showRiderMap, setShowRiderMap] = useState<boolean>(false);
  const [showAppStock, setShowAppStock] = useState<boolean>(false); // แผงเปิด/ปิดร้าน + เมนูหมด ของแอป delivery
  const [menuModalSearchQuery, setMenuModalSearchQuery] = useState("");
  const [calcInput, setCalcInput] = useState("");
  const [branchName, setBranchName] = useState<string>("KANBAN BOARD");
  
  const calcResult = useMemo(() => {
    try {
      const s = (calcInput || "").toString().replace(/[^0-9+\-*/().]/g, '');
      if (!s) return "-";
      const r = Function('"use strict";return (' + s + ')')();
      return isNaN(r) ? "ERR" : String(r);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e) {
      return "ERR";
    }
  }, [calcInput]);
  
  const [formData, setFormData] = useState<OrderFormData>({
    order_number: "",
    job_type: "ร้าน",
    menu: "",
    details: "",
    location_name: "",
    address: "",
    total_price: "",
    payment_method: "",
    lat: null,
    lng: null,
    contact_link: "",
    contact_source: "", 
  });

  // ปุ่ม "มีน้ำ": null = ให้ระบบเดาจากเมนู, true/false = พนักงานกดเลือกเอง
  const [drinkOverride, setDrinkOverride] = useState<boolean | null>(null);
  const drinkWords = useDrinkWords(); // คำตรวจจับ แก้ได้ที่ /setting
  const drinkWord = useMemo(() => detectDrink(formData.menu, drinkWords), [formData.menu, drinkWords]);
  const hasDrink = drinkOverride ?? !!drinkWord;

  // 🗂️ ใบสร้างออเดอร์ที่พับเก็บไว้ (เฉพาะเครื่องนี้)
  const [drafts, setDrafts] = useState<OrderDraft[]>([]);
  const activeDraftIdRef = useRef<string | null>(null); // ใบที่เปิดกรอกต่ออยู่ — ยังคงสำเนาไว้ในเครื่องจนกว่าจะสร้าง/ทิ้ง
  const autoNumbersRef = useRef<string[]>([]); // เลขที่ระบบเติมให้ฟอร์มนี้ (ไม่ใช่เลขที่แอดมินพิมพ์เอง)
  const formSessionRef = useRef(0); // เปลี่ยนทุกครั้งที่เปิด/สลับ/ปิดฟอร์ม ใช้ทิ้งผลลัพธ์ที่มาช้าของใบก่อนหน้า
  const canCreateOrder = currentUserRole === "admin" || currentUserRole === "superadmin";
  const showDraftTray = canCreateOrder && drafts.length > 0;

  useEffect(() => {
    if (!currentBranchId) return;
    let cancelled = false;
    loadDrafts(currentBranchId)
      .then((saved) => {
        if (cancelled) return;
        setDrafts((prev) => [
          ...saved.filter((d) => d.id !== activeDraftIdRef.current && !prev.some((x) => x.id === d.id)),
          ...prev.filter((d) => d.branchId === currentBranchId),
        ]);
      })
      .catch((err) => console.warn("[drafts] load failed", err));
    return () => { cancelled = true; };
  }, [currentBranchId]);

  const orderLineItems = useMemo(
    () => formData.menu.split("\n").filter((line) => line.trim() !== ""),
    [formData.menu]
  );

  const galleryRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [isDraggingBoard, setIsDraggingBoard] = useState(false);
  const [startDragX, setStartDragX] = useState(0);
  const [scrollDragLeft, setScrollDragLeft] = useState(0);

  const dbTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const googleTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const updatingOrdersRef = useRef(new Set<string>());
  const defaultMapCenter = useMemo(() => ({ lat: SHOP_LAT, lng: SHOP_LNG }), []);
  const [mapLibraries] = useState<"places"[]>(["places"]);
  const { isLoaded } = useJsApiLoader({
    id: "google-map-script",
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
    libraries: mapLibraries,
    language: "th",
    region: "TH",
  });
  // 🌟 เพิ่ม State นี้เพื่อให้ระบบนับเวลาแบบ Real-time สำหรับกระพริบบิลแดง
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const [updatingOrders, setUpdatingOrders] = useState<Set<string>>(new Set());
  const lockOrder = (orderId: string) => {
  setUpdatingOrders(prev => {
    const next = new Set(prev);
    next.add(orderId);
    return next;
  });
};

const unlockOrder = (orderId: string) => {
  setUpdatingOrders(prev => {
    const next = new Set(prev);
    next.delete(orderId);
    return next;
  });
};

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 30000); // อัปเดตทุก 30 วินาที
    return () => clearInterval(timer);
  }, []);
  
  // ---------------------------------------------------------------------------
  // 2. CORE FUNCTIONS
  // ---------------------------------------------------------------------------
  
  const calculateDistance = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };
  
  const showAlert = (title: string, message: string, icon: "success" | "error" | "warning" | "info" = "info") => {
    if (icon === "success") {
      toast.success(title, { description: message });
    } else if (icon === "error") {
      toast.error(title, { description: message });
    } else {
      Swal.fire({ title, text: message, icon, confirmButtonColor: "#3b82f6", confirmButtonText: "รับทราบ" });
    }
  };

  const showToast = useCallback((msg: string) => {
    const isEdit = msg.includes('แก้ไข') || msg.includes('✏️');
    const options = isEdit
      ? {
          duration: 8000, // เพิ่มเวลาแสดงผลเป็น 8 วินาที
          style: { fontSize: "1.25rem" },
        }
      : {};
    if (msg.includes('❌') || msg.includes('เกิดข้อผิดพลาด')) {
      toast.error(msg, options);
    } else if (msg.includes('🔔')) {
      toast.info(msg, options);
    } else {
      toast.success(msg, options);
    }
  }, []);

  const playSound = useCallback(async (type: 'new' | 'edit') => {
    const audioRef = type === 'new' ? newOrderAudioRef : editOrderAudioRef;
    if (audioRef.current) {
      // The user must interact with the document first for this to work.
      try {
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
        audioReadyRef.current = true;
        setAudioReady(true);
      } catch (error) {
        console.warn(`Could not play ${type} order sound automatically:`, error);
        audioReadyRef.current = false;
        setAudioReady(false);
        // If playback fails, it's likely due to browser policy.
        // A gentle nudge to the user can help them enable audio.
        toast.info("คลิกที่หน้าจอเพื่อเปิดใช้งานเสียงแจ้งเตือน", { duration: 5000 });
      }
    }
  }, []);

  const notifyRoles = async (roles: string[], title: string, body: string, link: string) => {
    try {
      const { data } = await supabase.from('profiles').select('fcm_token').in('role', roles).not('fcm_token', 'is', null);
      if (data && data.length > 0) {
        const tokens = data.map(u => u.fcm_token);
        await fetch('/api/send-push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tokens, title, message: body, link }) });
      }
    } catch (e) {
      console.error('Push Error:', e);
    }
  };

  const fetchAllBranchesTodaysOrders = useCallback(async () => {
    const { data: settings } = await supabase.from("store_settings").select("business_day_start").eq("id", 1).single();
    const businessDayStart = settings?.business_day_start || "07:00";

    const now = new Date();
    const [bizHour, bizMin] = businessDayStart.split(':').map(Number);

    const currentBizDate = new Date(now);
    if (now.getHours() < bizHour || (now.getHours() === bizHour && now.getMinutes() < bizMin)) {
      currentBizDate.setDate(currentBizDate.getDate() - 1);
    }
    
    const y = currentBizDate.getFullYear();
    const m = currentBizDate.getMonth();
    const d = currentBizDate.getDate();

    const startDate = new Date(y, m, d, bizHour, bizMin, 0, 0);
    const endDate = new Date(y, m, d + 1, bizHour, bizMin, 0, 0);

    const { count, error } = await supabase
      .from('orders')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', startDate.toISOString())
      .lt('created_at', endDate.toISOString())
      .or('is_archived.is.null,is_archived.eq.false')
      .or('is_deleted.is.null,is_deleted.eq.false');

    if (error) {
      console.error("Error fetching all branches' today's orders count:", error);
    } else if (count !== null) {
      setAllBranchesTodaysTotal(count);
    }
  }, []);

  const fetchOrdersAndLocations = useCallback(async () => {
    if (!currentBranchId) return;
    const seq = ++fetchSeqRef.current;

    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .select("*")
      .eq("branch_id", currentBranchId)
      .or("is_archived.is.null,is_archived.eq.false")
      .order("sort_index", { ascending: true })
      .order("created_at", { ascending: false });

    // มีการโหลดรอบใหม่กว่าเริ่มไปแล้ว → ทิ้งผลรอบนี้ กันข้อมูลเก่าทับข้อมูลใหม่ (และกันเสียงดังซ้ำ)
    if (seq !== fetchSeqRef.current) return;

    if (orderError) console.error("Error fetching orders:", orderError);
    if (orderData) {
      const activeOrders = orderData.filter((order) => order.is_deleted !== true);

      // 🔔 เทียบกับรอบก่อน: ออเดอร์ที่ไม่เคยเห็น = ใหม่, เมนูเปลี่ยน = แก้ไข
      // เสียงมาจากตรงนี้ที่เดียว ไม่ว่าจะมาจาก Realtime หรือรอบเช็คสำรอง → เน็ตหลุดช่วงไหนก็ไม่พลาด
      const known = knownOrdersRef.current;
      const nextKnown = new Map<string, string>();
      const newOrders: Order[] = [];
      const editedOrders: Order[] = [];
      for (const o of activeOrders as Order[]) {
        const menu = o.menu ?? "";
        nextKnown.set(o.id, menu);
        if (!known) continue;
        if (!known.has(o.id)) newOrders.push(o);
        else if (known.get(o.id) !== menu) editedOrders.push(o);
      }
      knownOrdersRef.current = nextKnown;

      // ❌ ลูกค้ายกเลิกจากแอป: การ์ดที่เคยอยู่บนบอร์ดหายไป → แจ้งให้ครัวรู้ (ไม่ทำอาหารเผื่อ)
      const cancelledByCustomer = known
        ? (orderData as (Order & { cancelled_by?: string | null; cancel_reason?: string | null })[]).filter(
            (o) => o.is_deleted === true && o.cancelled_by === "customer" && known.has(o.id)
          )
        : [];
      if (cancelledByCustomer.length > 0) playSound("edit");
      cancelledByCustomer.forEach((o) =>
        showToast(`❌ ลูกค้ายกเลิกออเดอร์ #${o.order_number}${o.cancel_reason ? ` (${o.cancel_reason})` : ""}`)
      );

      if (newOrders.length > 0) {
        playSound("new");
        newOrders.forEach((o) => showToast(`🔔 มีออเดอร์ใหม่เข้า! ออเดอร์ที่ ${o.order_number}`));
      } else if (editedOrders.length > 0) {
        playSound("edit");
      }
      editedOrders.forEach((o) => showToast(`✏️ ออเดอร์ #${o.order_number} มีการแก้ไขเมนู! 📝`));

      setOrders(activeOrders as Order[]);
      setOrderEdits(findOrderEdits(currentBranchId, activeOrders as Order[]));

      const halfPriceOrders = activeOrders.filter(
        (order) => order.payment_method === "คนละครึ่ง"
      );
      setHalfPriceOrdersTotal(halfPriceOrders.length);
      setHalfPriceOrdersPending(
        halfPriceOrders.filter((o) =>
          ["ออเดอร์ใหม่", "กำลังทำ", "รับงาน"].includes(o.status)
        ).length
      );
    }

    const { data: menuData } = await supabase
      .from("branch_menus")
      .select("*")
      .eq("branch_id", currentBranchId)
      .order("created_at", { ascending: false });

    const { data: sourceData } = await supabase
      .from("contact_sources")
      .select("*")
      .eq("branch_id", currentBranchId)
      .order("created_at", { ascending: true }); 

    if (menuData) setAllBranchMenus(menuData as BranchMenu[]);
    if (sourceData) setContactSources(sourceData as ContactSource[]);

  }, [currentBranchId, playSound, showToast]);

  // ---------------------------------------------------------------------------
  // 3. EFFECTS
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const requestWakeLock = async () => {
      // 🌟 1. ดักไว้ก่อนเลยว่า ถ้าไม่ได้เปิดหน้านี้อยู่ (อยู่แท็บอื่น/พับจอ) ไม่ต้องทำงาน
      if (document.visibilityState !== 'visible') return;

      try {
        if ('wakeLock' in navigator) {
          const nav = navigator as NavigatorWithWakeLock;
          if (nav.wakeLock) {
              const lock = await nav.wakeLock.request('screen');
              wakeLockRef.current = lock;
              lock.addEventListener('release', () => {
                console.log('Screen Wake Lock was released');
              });
          }
        }
      } catch (err) {
        // แอบเช็คเพิ่มนิดนึง เผื่อเผลอสลับหน้าจอกะทันหัน จะได้ไม่ต้อง log ให้รก
        if ((err as Error).name !== 'NotAllowedError') {
          console.error(`Wake Lock error: ${err}`);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };

    // 🌟 2. เช็คก่อนเรียกใช้งานครั้งแรก
    if (document.visibilityState === 'visible') {
      requestWakeLock();
    }
    
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().then(() => {
          wakeLockRef.current = null;
        }).catch(() => {}); // ดัก error เงียบๆ ตอน release
      }
    };
  }, []);

  useEffect(() => {
    // Initialize audio elements on the client side
    newOrderAudioRef.current = new Audio(NEW_ORDER_SOUND_URL);
    newOrderAudioRef.current.volume = 1;
    editOrderAudioRef.current = new Audio(EDIT_ORDER_SOUND_URL);
    editOrderAudioRef.current.volume = 1;

    // This function attempts to "unlock" the audio context by playing and pausing
    // the audio on the first user interaction. This is a common workaround for
    // browser autoplay policies that block sound until a user gesture.
    // ลองเล่นแบบเสียง 0 แล้วหยุดทันที → ถ้าเบราว์เซอร์ยอม แปลว่าเสียงแจ้งเตือนพร้อม
    // listener ไม่ถอดออก: ถ้าเบราว์เซอร์รีโหลด/ล็อกเสียงอีกรอบ แตะจอครั้งถัดไปก็ปลดล็อกใหม่ได้
    const unlockAudio = () => {
        if (audioReadyRef.current) return;
        const playAndPause = async (audioElement: HTMLAudioElement | null) => {
            if (!audioElement || !audioElement.paused) return;
            audioElement.volume = 0;
            try {
                await audioElement.play();
                audioElement.pause();
                audioElement.currentTime = 0;
            } finally {
                audioElement.volume = 1;
            }
        };
        Promise.all([playAndPause(newOrderAudioRef.current), playAndPause(editOrderAudioRef.current)])
          .then(() => {
            audioReadyRef.current = true;
            setAudioReady(true);
          })
          .catch(() => {
            // เบราว์เซอร์ยังไม่ยอมให้เล่นเสียง (ยังไม่ได้แตะจอ) — รอแตะครั้งถัดไป
          });
    };

    unlockAudio(); // บางเครื่อง (เช่นติดตั้งเป็นแอป/เปิดบ่อย) อนุญาตเสียงได้เลยโดยไม่ต้องแตะ

    document.body.addEventListener('click', unlockAudio);
    document.body.addEventListener('touchstart', unlockAudio);
    document.body.addEventListener('keydown', unlockAudio);

    return () => {
      document.body.removeEventListener('click', unlockAudio);
      document.body.removeEventListener('touchstart', unlockAudio);
      document.body.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  useEffect(() => {
    const fetchSettings = async () => {
      const { data } = await supabase.from("store_settings").select("emergency_reveal_contacts").eq("id", 1).single();
      if (data) setIsEmergencyMode(data.emergency_reveal_contacts);
    };
    fetchSettings();

    const settingsChannel = supabase
      .channel("public:store_settings")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "store_settings", filter: "id=eq.1" }, (payload) => {
        setIsEmergencyMode(payload.new.emergency_reveal_contacts);
      }).subscribe();

    const fetchBranchAndTheme = async () => {
      const { data } = await supabase.from("branches").select("id, name, theme_bg_color, theme_bg_image, theme_bg_option").eq("slug", branchSlug).single();
      if (data) {
        setCurrentBranchId(data.id);
        if (data.name) setBranchName(data.name);
        if (data.theme_bg_color) setBgColor(data.theme_bg_color);
        if (data.theme_bg_image) setBgImage(data.theme_bg_image);
        if (data.theme_bg_option) setBgOption(data.theme_bg_option as "cover" | "contain" | "repeat");
      } else {
        setCurrentBranchId(branchSlug);
      }
    };
    fetchBranchAndTheme();

    const themeChannel = supabase
      .channel("public:branches:theme")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "branches", filter: `slug=eq.${branchSlug}` }, (payload) => {
          if (payload.new.theme_bg_color) setBgColor(payload.new.theme_bg_color);
          if (payload.new.theme_bg_image) setBgImage(payload.new.theme_bg_image);
          if (payload.new.theme_bg_option) setBgOption(payload.new.theme_bg_option as "cover" | "contain" | "repeat");
        }
      ).subscribe();

    return () => {
      supabase.removeChannel(settingsChannel);
      supabase.removeChannel(themeChannel);
    };
  }, [branchSlug]);

  useEffect(() => {
    if (!currentBranchId) return;

    const checkAuthAndInit = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        window.location.href = "/login";
        return;
      }
      const { data: profile, error } = await supabase.from("profiles").select("role, username").eq("id", session.user.id).single();

      if (error || !profile || !["admin", "kitchen", "superadmin"].includes(profile.role)) {
        alert("สิทธิ์การเข้าถึงถูกปฏิเสธ! คุณถูกพาไปยังหน้าของไรเดอร์");
        window.location.href = "/rider";
        return;
      }
      
      // Fetch attendance status for kitchen staff
      if (profile.role === 'kitchen') {
        const { data: attData, error: attError } = await supabase
          .from("rider_attendance")
          .select("id, check_in, check_out")
          .eq("rider_id", session.user.id)
          .is("check_out", null)
          .order("check_in", { ascending: false });

        if (attError) {
          console.error("Error fetching kitchen attendance:", attError);
          setActiveAttendance(null);
        } else {
          setActiveAttendance(attData && attData.length > 0 ? attData[0] : null);
        }
      }

      setCurrentUser(session.user);
      setAdminName(profile.username || (profile.role === "admin" ? "แอดมิน" : "แม่ครัว" ));
      setCurrentUserRole(profile.role);
      setIsMounted(true);
      fetchOrdersAndLocations();
      
      if (profile.role === 'admin' || profile.role === 'superadmin' || profile.role === 'kitchen') {
        fetchAllBranchesTodaysOrders();
      }
    };

    checkAuthAndInit();

    let channelActive = true;
    orderChannelStatusRef.current = "";
    const orderChannel = supabase
      .channel(`orders-${currentBranchId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `branch_id=eq.${currentBranchId}`,
        },
        () => {
          // ดึงออเดอร์ใหม่ทั้งชุด — เสียง/แจ้งเตือน (ใหม่ / แก้เมนู) คำนวณใน fetchOrdersAndLocations
          fetchOrdersAndLocations();
        }
      )
      .subscribe((status, err) => {
        if (!channelActive) return; // callback ของ channel เก่าที่ถูกถอดไปแล้ว
        orderChannelStatusRef.current = status;
        if (status === "SUBSCRIBED") {
          setRealtimeOk(true);
          // เพิ่งต่อติด (ครั้งแรก/หลังหลุด) → ดึงของที่อาจพลาดไประหว่างหลุด
          fetchOrdersAndLocations();
          fetchAllBranchesTodaysOrders();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn("[board] orders channel", status, err?.message);
          setRealtimeOk(false);
        }
      });

    const syncChannel = supabase
      .channel("public:sync_menus_sources")
      .on("broadcast", { event: "sync" }, (payload) => {
        if (payload.payload?.branch_id === currentBranchId) {
          fetchOrdersAndLocations();
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "branch_menus", filter: `branch_id=eq.${currentBranchId}` }, () => fetchOrdersAndLocations())
      .on("postgres_changes", { event: "*", schema: "public", table: "contact_sources", filter: `branch_id=eq.${currentBranchId}` }, () => fetchOrdersAndLocations())
      .subscribe();
      
    // 🌟 เพิ่ม Channel ใหม่: ดักจับการเปลี่ยนแปลงออเดอร์ของ "ทุกสาขา" เพื่ออัปเดตยอดรวม
    const globalOrderChannel = supabase
      .channel("public:all_orders_count")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        // เมื่อมีออเดอร์เข้า/ลบ/เปลี่ยนสถานะ จากสาขาไหนก็ตาม ให้คำนวณยอดรวมทุกสาขาใหม่
        fetchAllBranchesTodaysOrders();
      })
      .subscribe();

    return () => {
      channelActive = false;
      supabase.removeChannel(orderChannel);
      supabase.removeChannel(syncChannel);
      supabase.removeChannel(globalOrderChannel); // 🌟 อย่าลืมเคลียร์ Channel เมื่อปิดหน้าเว็บ
    };
  }, [fetchOrdersAndLocations, currentBranchId, fetchAllBranchesTodaysOrders, reconnectKey]);

  // เปลี่ยนสาขา → ล้างรายการออเดอร์ที่จำไว้ (รอบแรกของสาขาใหม่จะไม่ดัง)
  useEffect(() => {
    knownOrdersRef.current = null;
  }, [currentBranchId]);

  // 🛟 ตัวเฝ้าระวัง: บอร์ดเปิดทิ้งไว้ทั้งวัน การเชื่อมต่อสดอาจหลุดเงียบๆ (จอดับ, เน็ตสะดุด, token หมดอายุ)
  // - กลับมาที่หน้าจอ / เน็ตกลับมา → ต่ออายุ token + ดึงออเดอร์ล่าสุดทันที
  // - เช็คทุก 1 นาทีเป็นตัวสำรอง ออเดอร์ที่ Realtime ส่งไม่ถึงก็ยังดังภายใน 1 นาที
  // - channel ไม่กลับมาต่อติดเกิน ~2 นาที → สร้าง channel ใหม่ทั้งชุด
  useEffect(() => {
    if (!currentBranchId) return;
    let lastResync = 0;
    let badChecks = 0;

    const resync = async () => {
      const now = Date.now();
      if (now - lastResync < 5000) return; // กันยิงซ้ำ (visible + online มาพร้อมกัน)
      lastResync = now;
      // getSession จะต่ออายุ token ให้ถ้าหมดอายุ แล้ว Realtime รับ token ใหม่อัตโนมัติ
      await supabase.auth.getSession();
      fetchOrdersAndLocations();
      fetchAllBranchesTodaysOrders();
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") void resync();
    };
    const onOnline = () => void resync();
    const onOffline = () => setRealtimeOk(false);

    const timer = setInterval(() => {
      void resync();
      if (orderChannelStatusRef.current === "SUBSCRIBED") {
        badChecks = 0;
      } else if (++badChecks >= 2) {
        badChecks = 0;
        console.warn("[board] orders channel stuck at", orderChannelStatusRef.current, "→ rebuilding");
        setReconnectKey((k) => k + 1);
      }
    }, 60_000);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("pageshow", onOnline);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("pageshow", onOnline);
    };
  }, [currentBranchId, fetchOrdersAndLocations, fetchAllBranchesTodaysOrders]);

  useEffect(() => {
    if (imageGallery && galleryRef.current) {
      const target = galleryRef.current.children[imageGallery.startIndex] as HTMLElement;
      if (target) galleryRef.current.scrollLeft = target.offsetLeft;
    }
  }, [imageGallery]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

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
      async (position) => {
        if (position.coords.accuracy > 150) {
          console.warn(`[GPS] Ignore low accuracy: ${position.coords.accuracy}m`);
          return;
        }

        setGpsEnabled(true);
        setLocationError(null);
        setMyLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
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
  }, [currentUser]);


  // ---------------------------------------------------------------------------
  // 4. EVENT HANDLERS
  // ---------------------------------------------------------------------------

  const scrollGallery = (direction: "left" | "right") => {
    setImgScale(1);
    if (galleryRef.current) {
      const { clientWidth } = galleryRef.current;
      const scrollAmount = direction === "left" ? -clientWidth : clientWidth;
      galleryRef.current.scrollBy({ left: scrollAmount, behavior: "smooth" });
    }
  };


  const uploadImage = async (file: File): Promise<string | null> => {
    try {
      return await uploadMedia(file, "order");
    } catch {
      return null;
    }
  };

  const handleLocationSearch = (text: string) => {
    setFormData({ ...formData, location_name: text });
    if (dbTimeoutRef.current) clearTimeout(dbTimeoutRef.current);
    if (googleTimeoutRef.current) clearTimeout(googleTimeoutRef.current);
    if (text.trim().length < 2) {
      setUnifiedResults([]);
      setShowSuggestions(false);
      return;
    }

    const session = formSessionRef.current;
    dbTimeoutRef.current = setTimeout(async () => {
      const { data: storeData } = await supabase.from("saved_locations").select("*").ilike("name", `%${text}%`).limit(5);
      if (session !== formSessionRef.current) return;
      let storeResults: UnifiedSearchResult[] = [];
      if (storeData && storeData.length > 0) {
        storeResults = (storeData as SavedLocation[]).map((loc) => ({
          type: "store" as const,
          name: loc.name,
          address: loc.address || "หมุดบันทึก",
          lat: loc.lat,
          lng: loc.lng,
          distanceText: `${calculateDistance(SHOP_LAT, SHOP_LNG, loc.lat, loc.lng).toFixed(1)} km`,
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
            locationBias: { radius: 20000, center: { lat: SHOP_LAT, lng: SHOP_LNG } },
          },
          (predictions, status) => {
            if (session !== formSessionRef.current) return;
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
          },
        );
      }
    }, 1500);
  };

  const selectUnifiedResult = (item: UnifiedSearchResult) => {
    if (item.type === "store" && item.lat && item.lng) {
      setFormData({
        ...formData,
        location_name: item.name,
        address: item.address || "",
        lat: item.lat,
        lng: item.lng,
      });
      setShowSuggestions(false);
    } else if (item.type === "google" && item.place_id && isLoaded) {
      const session = formSessionRef.current;
      const geocoder = new window.google.maps.Geocoder();
      geocoder.geocode({ placeId: item.place_id }, (results, status) => {
        if (session !== formSessionRef.current) return;
        if (status === "OK" && results && results[0]) {
          const loc = results[0].geometry.location;
          setFormData({
            ...formData,
            location_name: item.name,
            address: results[0].formatted_address || item.address || "",
            lat: loc.lat(),
            lng: loc.lng(),
          });
        }
        setShowSuggestions(false);
      });
    }
  };

  // เริ่มฟอร์มรอบใหม่: ตัดงานค้างของใบก่อนหน้า (ค้นหาที่อยู่/อ่านรูป) ไม่ให้ไปโผล่ในใบถัดไป
  const startFormSession = () => {
    formSessionRef.current += 1;
    if (dbTimeoutRef.current) clearTimeout(dbTimeoutRef.current);
    if (googleTimeoutRef.current) clearTimeout(googleTimeoutRef.current);
    setUnifiedResults([]);
    setShowSuggestions(false);
  };

  const guessNextNumber = () => {
    const numberedOrders = orders.map(o => {
        const match = String(o.order_number).match(/\d+/);
        return match ? parseInt(match[0], 10) : NaN;
    }).filter(n => !isNaN(n));
    const maxNum = numberedOrders.length > 0 ? Math.max(...numberedOrders) : 0;
    return (maxNum + 1).toString();
  };

  // ดึงเลขถัดไปจาก DB (นับรวมออเดอร์จากแอปลูกค้าด้วย) — ถ้าแอดมินยังไม่ได้แก้เลขเอง ค่อยเปลี่ยนให้
  const refreshAutoNumber = (guess: string) => {
    autoNumbersRef.current = [guess];
    if (!currentBranchId) return;
    const session = formSessionRef.current;
    supabase.rpc("next_order_number", { p_branch_id: currentBranchId }).then(({ data, error }) => {
      if (error || !data || session !== formSessionRef.current) return;
      autoNumbersRef.current = [guess, String(data)];
      setFormData(prev => (prev.order_number === guess ? { ...prev, order_number: String(data) } : prev));
    });
  };

  const openCreateModal = () => {
    const nextNum = guessNextNumber();

    startFormSession();
    activeDraftIdRef.current = null;
    setEditingId(null);
    setFormData({
      order_number: nextNum,
      job_type: "ร้าน",
      menu: "",
      details: "",
      location_name: "",
      address: "",
      total_price: "",
      payment_method: "",
      lat: null,
      lng: null,
      contact_link: "",
      contact_source: "",
    });
    setDrinkOverride(null);
    setImageFiles([]);
    setImagePreviews([]);
    setExistingImages([]);
    setIsModalOpen(true);
    refreshAutoNumber(nextNum);
  };

  const removeFromDraftTray = (id: string) => setDrafts((prev) => prev.filter((d) => d.id !== id));

  const addDraft = (draft: OrderDraft) => {
    setDrafts((prev) => [...prev.filter((d) => d.id !== draft.id), draft]);
    saveDraft(draft).catch((err) => {
      console.warn("[drafts] save failed", err);
      toast.warning("พับไว้แล้ว แต่บันทึกลงเครื่องไม่ได้", { description: "ถ้ารีเฟรชหน้าจอ ใบนี้จะหาย" });
    });
  };

  const forgetDraft = (id: string) => {
    deleteDraft(id).catch((err) => console.warn("[drafts] delete failed", err));
  };

  const isFormFilled = () => !editingId && hasFormContent(formData, imageFiles.length);

  const currentFormAsDraft = (): OrderDraft => {
    const num = formData.order_number.trim();
    return {
      id: activeDraftIdRef.current ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      branchId: currentBranchId ?? branchSlug,
      savedAt: Date.now(),
      autoNumber: !num || autoNumbersRef.current.includes(num),
      formData,
      drinkOverride,
      files: imageFiles,
    };
  };

  // พับใบที่เปิดอยู่ลงแถบล่าง (ใบเปล่าไม่ต้องเก็บ)
  const stashCurrentForm = () => {
    if (!isModalOpen || editingId) return;
    if (isFormFilled()) addDraft(currentFormAsDraft());
    else if (activeDraftIdRef.current) forgetDraft(activeDraftIdRef.current);
    activeDraftIdRef.current = null;
  };

  const closeForm = () => {
    startFormSession();
    activeDraftIdRef.current = null;
    setIsModalOpen(false);
  };

  const foldForm = () => {
    if (isUploading) return;
    stashCurrentForm();
    closeForm();
  };

  const openNewFromTray = () => {
    if (isUploading) return;
    stashCurrentForm();
    openCreateModal();
  };

  const resumeDraft = (draft: OrderDraft) => {
    if (isUploading) return;
    stashCurrentForm();
    startFormSession();
    removeFromDraftTray(draft.id);
    activeDraftIdRef.current = draft.id;

    const guess = guessNextNumber();
    setEditingId(null);
    setFormData(draft.autoNumber ? { ...draft.formData, order_number: guess } : draft.formData);
    setDrinkOverride(draft.drinkOverride);
    setExistingImages([]);
    setImageFiles([]);
    setImagePreviews([]);
    handleAddFiles(draft.files);
    setIsModalOpen(true);
    if (draft.autoNumber) refreshAutoNumber(guess);
    else autoNumbersRef.current = [];
  };

  const discardDraft = (draft: OrderDraft) => {
    removeFromDraftTray(draft.id);
    forgetDraft(draft.id);
    toast("ทิ้งใบที่พับไว้แล้ว", {
      duration: 8000,
      action: { label: "เอาคืน", onClick: () => addDraft(draft) },
    });
  };

  const requestCloseForm = async () => {
    // แก้ออเดอร์เดิม / กำลังบันทึก / ยังไม่ได้กรอกอะไร → ปิดเลยเหมือนเดิม
    if (isUploading || !isFormFilled()) {
      if (!isUploading && !editingId && activeDraftIdRef.current) forgetDraft(activeDraftIdRef.current);
      closeForm();
      return;
    }
    const result = await Swal.fire({
      title: "ใบนี้กรอกไว้แล้ว จะเก็บไหม?",
      icon: "question",
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: "พับเก็บไว้",
      denyButtonText: "ทิ้งใบนี้",
      cancelButtonText: "กรอกต่อ",
      confirmButtonColor: "#3b82f6",
      denyButtonColor: "#e11d48",
    });
    if (result.isConfirmed) foldForm();
    else if (result.isDenied) {
      const draft = currentFormAsDraft();
      closeForm();
      discardDraft(draft);
    }
  };

  const openEditModal = (order: Order & { contact_link?: string; contact_source?: string }) => {
    startFormSession();
    activeDraftIdRef.current = null;
    setEditingId(order.id);
    setFormData({
      order_number: order.order_number,
      job_type: order.job_type,
      menu: order.menu || "",
      details: order.details || "",
      location_name: order.address || "",
      address: "",
      total_price: order.total_price ? order.total_price.toString() : "",
      payment_method: order.payment_method || "โอน",
      lat: order.lat || null,
      lng: order.lng || null,
      contact_link: order.contact_link || "",
      contact_source: order.contact_source || "",
    });
    // ค่าที่บันทึกไว้ต่างจากที่ระบบเดา = พนักงานเคยกดเลือกเอง → คงค่านั้นไว้
    const savedDrink = !!order.has_drink;
    setDrinkOverride(savedDrink === !!detectDrink(order.menu, drinkWords) ? null : savedDrink);
    if (order.image_url) setExistingImages(order.image_url.split(",").filter(Boolean));
    else setExistingImages([]);
    
    setImageFiles([]);
    setImagePreviews([]);
    setIsModalOpen(true);
  };

  const handleAddFiles = (files: FileList | File[]) => {
    const validFiles = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (validFiles.length === 0) return;
    const session = formSessionRef.current;
    setImageFiles((prev) => [...prev, ...validFiles]);
    validFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (session === formSessionRef.current) setImagePreviews((prev) => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handlePasteImage = (event: React.ClipboardEvent) => {
    event.preventDefault();
    const items = event.clipboardData.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === "file" && items[i].type.startsWith("image/")) {
        const file = items[i].getAsFile();
        if (file) files.push(file);
      }
    }
    handleAddFiles(files);
  };

  const handleDropImage = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer.files) handleAddFiles(event.dataTransfer.files);
  };

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) handleAddFiles(event.target.files);
  };

  const removeExistingImage = (index: number) => {
    setExistingImages((prev) => prev.filter((_, i) => i !== index));
  };

  const removeNewImage = (index: number) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUploading(true);
    const filesToUpload = [...imageFiles];
    const currentExisting = [...existingImages];

    let finalOrderNumber = formData.order_number.trim();
    // ออเดอร์ใหม่ที่เว้นเลขว่าง → ส่งว่างไปให้ DB รันเลขเอง (trigger assign_order_number)
    if (!finalOrderNumber && editingId) {
      const numberedOrders = orders.map(o => {
          const match = String(o.order_number).match(/\d+/);
          return match ? parseInt(match[0], 10) : NaN;
      }).filter(n => !isNaN(n));
      const maxNum = numberedOrders.length > 0 ? Math.max(...numberedOrders) : 0;
      finalOrderNumber = (maxNum + 1).toString();
    }

    const cleanPrice = formData.job_type === "shopee" ? 0 : parseInt(formData.total_price.replace(/[^0-9]/g, ""), 10) || 0;

    const orderData = {
      order_number: finalOrderNumber,
      job_type: formData.job_type,
      menu: formData.menu.trim(),
      has_drink: formData.job_type === "shopee" ? false : hasDrink,
      details: formData.details.trim() || "",
      address: formData.job_type === "shopee" ? null : formData.location_name,
      image_url: currentExisting.join(","),
      total_price: cleanPrice,
      payment_method: formData.job_type === "shopee" ? "โอน" : formData.payment_method,
      lat: formData.job_type === "shopee" ? null : formData.lat,
      lng: formData.job_type === "shopee" ? null : formData.lng,
      contact_link: formData.contact_link.trim(),
      contact_source: formData.contact_source.trim(),
    };

    let targetId = editingId;
    const isEdit = !!editingId;
    const submittedDraftId = activeDraftIdRef.current;

    if (isEdit) {
      // Logic for editing an existing order
      const oldOrder = orders.find(o => o.id === editingId);
      const isMenuChanged = oldOrder && oldOrder.menu !== orderData.menu;
      setOrders(prev => prev.map((o) => (o.id === editingId ? { ...o, ...orderData } as Order : o)));
      
      const { error } = await supabase.from("orders").update(orderData).eq("id", editingId);
      if (error) {
        console.warn("Error updating order, might be false positive:", error);
      } else {
        // 🌟 ถอดเสียงออกจากตรงนี้ แล้วไปดังตอน Realtime เพื่อให้ทุกเครื่องได้ยินพร้อมกัน!
        if (isMenuChanged) {
            showToast(`✏️ แก้ไขเมนูออเดอร์ #${finalOrderNumber} แล้ว 📝`);
        }
        const { error: logError } = await supabase.from("activity_logs").insert([{
          branch_id: currentBranchId,
          user_name: adminName,
          action: "EDIT_ORDER",
          details: `แก้ไขข้อมูลออเดอร์ #${finalOrderNumber}`
        }]);
        if (logError) console.error("Failed to log order edit:", logError);
      }
    } else {
      // Logic for creating a new order
      // DB (trigger assign_order_number) เป็นคนออกเลข: ว่าง = รันอัตโนมัติ, ซ้ำกับออเดอร์บนบอร์ด = เลื่อน +1 ให้
      const { data, error } = await supabase.from("orders").insert([{ ...orderData, order_number: finalOrderNumber || null, branch_id: currentBranchId, status: "ออเดอร์ใหม่" }]).select();
      
      if (error) {
        console.error("Error inserting order:", error);
        showAlert("เกิดข้อผิดพลาด", "ไม่สามารถสร้างออเดอร์ได้", "error");
        setIsUploading(false);
        return;
      }
      
      if (data && data.length > 0) {
        targetId = data[0].id;
        if (submittedDraftId) forgetDraft(submittedDraftId);
        activeDraftIdRef.current = null;
        finalOrderNumber = data[0].order_number; // เลขจริงที่ DB ออกให้
        setOrders(prev => [data[0] as Order, ...prev]);
        showToast("สร้างออเดอร์สำเร็จ! 🚀");
        
        const { error: logError } = await supabase.from("activity_logs").insert([{
          branch_id: currentBranchId,
          user_name: adminName,
          action: "CREATE_ORDER",
          details: `สร้างออเดอร์ใหม่ #${finalOrderNumber}`
        }]);
        if (logError) console.error("Failed to log order creation:", logError);

        notifyRoles(
          ['kitchen', 'rider', 'admin', 'superadmin'], 
          "✨ มีออเดอร์ใหม่เข้า!", 
          `ออเดอร์ #${finalOrderNumber} รอการยืนยัน`, 
          `/board/${branchSlug}`
        );
      }
    }

    // This part now runs for both new and edited orders if there are images.
    if (filesToUpload.length > 0 && targetId) {
      // อัปโหลดทุกรูปพร้อมกัน (เดิมทีละรูป) — ลำดับรูปยังเหมือนที่เลือก
      const uploadedUrls = (await Promise.all(filesToUpload.map(uploadImage))).filter((u): u is string => !!u);
      if (uploadedUrls.length > 0) {
        const finalUrls = [...currentExisting, ...uploadedUrls].join(",");
        await supabase.from("orders").update({ image_url: finalUrls }).eq("id", targetId);
        showToast("อัปโหลดรูปภาพทั้งหมดเสร็จสิ้น! 📸");
        // We only fetch all orders again if it's a new order with images,
        // edits are handled optimistically.
        if (!isEdit) {
          fetchOrdersAndLocations();
        } else {
          // Optimistically update the single edited order's image_url
          setOrders(prev => prev.map(o => o.id === targetId ? { ...o, image_url: finalUrls } as Order : o));
        }
      }
    }
    
    setIsUploading(false);
    closeForm();
    setImageFiles([]);
    setImagePreviews([]);
    setExistingImages([]);
  };

  // 🌟 1. เปลี่ยนสถานะผ่าน Modal
  const executeStatusChange = async (newStatus: string) => {
    if (!statusModal.order) return;

    const targetOrder = statusModal.order;
    if (updatingOrdersRef.current.has(targetOrder.id)) return;

    try {
      updatingOrdersRef.current.add(targetOrder.id);
      lockOrder(targetOrder.id);

      setStatusModal({ isOpen: false, order: null });

      const updateData: { status: string; end_time?: string } = {
        status: newStatus,
      };

      if (
        newStatus === "ส่งแล้ว/เสร็จ" &&
        targetOrder.job_type === "shopee"
      ) {
        updateData.end_time = new Date().toISOString();
      }

      // 🌟 1. อัปเดตหน้าจอทันที
      setOrders(prev => prev.map(o => 
        o.id === targetOrder.id ? { ...o, ...updateData } as Order : o
      ));

      const { error } = await supabase
        .from("orders")
        .update(updateData)
        .eq("id", targetOrder.id);

      // 🌟 2. แจ้งเตือนเฉพาะตอนที่ Database บันทึกสำเร็จ
      if (!error) {
        showToast(`เปลี่ยนสถานะเป็น "${newStatus}" แล้ว! 🔄`);
        
        await supabase.from("activity_logs").insert([{
          branch_id: currentBranchId,
          user_name: adminName,
          action: "CHANGE_STATUS",
          details: `ปรับสถานะออเดอร์ #${targetOrder.order_number} เป็น "${newStatus}"`
        }]);

        notifyRoles(
          ['rider','admin','superadmin','kitchen'],
          "🔄 อัปเดตสถานะออเดอร์",
          `ออเดอร์ #${targetOrder.order_number} ถูกเปลี่ยนเป็น: ${newStatus}`,
          `/board/${branchSlug}`
        );
      } else {
        console.error("Update failed:", error);
        toast.error("❌ เปลี่ยนสถานะไม่สำเร็จ (อาจติดสิทธิ์การเข้าถึง)");
        fetchOrdersAndLocations(); // ดึงข้อมูลเก่ากลับมาถ้า error
      }

    } finally {
      updatingOrdersRef.current.delete(targetOrder.id);
      unlockOrder(targetOrder.id);
    }
  };

  // 🌟 2. เริ่มทำอาหาร
  const handleStartOrder = async (orderId: string) => {
    if (updatingOrdersRef.current.has(orderId)) return;

    try {
      updatingOrdersRef.current.add(orderId);
      lockOrder(orderId);

      const targetOrder = orders.find(o => o.id === orderId);
      if (!targetOrder) return;

      // 🌟 1. อัปเดตหน้าจอทันที
      setOrders(prev => prev.map(o => 
        o.id === orderId ? { ...o, status: "กำลังทำ" } as Order : o
      ));

      const { error } = await supabase
        .from("orders")
        .update({
          status: "กำลังทำ"
        })
        .eq("id", orderId);

      // 🌟 2. แจ้งเตือนเฉพาะตอนที่ Database บันทึกสำเร็จ
      if (!error) {
        showToast("ครัวเริ่มทำอาหารแล้ว! 🍳");
        const orderNum = targetOrder.order_number || "ล่าสุด";

        await supabase.from("activity_logs").insert([{
          branch_id: currentBranchId,
          user_name: adminName,
          action: "CHANGE_STATUS",
          details: `เริ่มทำอาหารออเดอร์ #${orderNum} (สถานะ: กำลังทำ)`
        }]);

        await notifyRoles(
          ['rider', 'admin', 'superadmin'],
          "🍳 ครัวกำลังทำอาหาร",
          `ออเดอร์ #${orderNum} เริ่มปรุงแล้ว`,
          `/board/${branchSlug}`
        );
      } else {
        console.error("Update failed:", error);
        toast.error("❌ เปลี่ยนสถานะไม่สำเร็จ (อาจติดสิทธิ์การเข้าถึง)");
        fetchOrdersAndLocations(); // ดึงข้อมูลเก่ากลับมาถ้า error
      }
    } finally {
      updatingOrdersRef.current.delete(orderId);
      unlockOrder(orderId);
    }
  };

  // 🌟 3. ทำอาหารเสร็จ
  const handleFinishOrder = async (orderId: string) => {
    if (updatingOrdersRef.current.has(orderId)) return;

    try {
      updatingOrdersRef.current.add(orderId);
      lockOrder(orderId);

      const targetOrder = orders.find((o) => o.id === orderId);
      if (!targetOrder) return;

      const isShopee = targetOrder.job_type === "shopee";
      const nextStatus = isShopee ? "ส่งแล้ว/เสร็จ" : "รับงาน";

      const updateData: { status: string; end_time?: string } = {
        status: nextStatus,
      };

      if (isShopee) {
        updateData.end_time = new Date().toISOString();
      }

      // 🌟 1. อัปเดตหน้าจอทันที
      setOrders(prev => prev.map(o => 
        o.id === orderId ? { ...o, ...updateData } as Order : o
      ));

      const { error } = await supabase
        .from("orders")
        .update(updateData)
        .eq("id", orderId);

      // 🌟 2. แจ้งเตือนเฉพาะตอนที่ Database บันทึกสำเร็จ
      if (!error) {
        showToast(
          isShopee
            ? "ส่งมอบให้ขนส่ง Shopee สำเร็จ! 📦"
            : "อาหารเสร็จแล้ว รอไรเดอร์มารับ! 🛵"
        );
        const orderNum = targetOrder.order_number || "ล่าสุด";

        await supabase.from("activity_logs").insert([{
          branch_id: currentBranchId,
          user_name: adminName,
          action: "CHANGE_STATUS",
          details: `ทำอาหารออเดอร์ #${orderNum} เสร็จแล้ว (สถานะ: ${nextStatus})`
        }]);

        await notifyRoles(
          ['rider', 'admin', 'superadmin'],
          "📦 อาหารพร้อมส่ง!",
          `ออเดอร์ #${orderNum} เสร็จแล้ว ไรเดอร์มารับได้เลย`,
          `/board/${branchSlug}`
        );
      } else {
        console.error("Update failed:", error);
        toast.error("❌ เปลี่ยนสถานะไม่สำเร็จ (อาจติดสิทธิ์การเข้าถึง)");
        fetchOrdersAndLocations(); // ดึงข้อมูลเก่ากลับมาถ้า error
      }
    } finally {
      updatingOrdersRef.current.delete(orderId);
      unlockOrder(orderId);
    }
  };

    const handleUnassignRider = async (orderId: string) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;

    Swal.fire({
      title: 'ดึงงานออกจากไรเดอร์?',
      text: `คุณต้องการดึงออเดอร์ #${order.order_number} ออกจาก ${order.rider_name} ใช่หรือไม่?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#eab308',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ใช่, ดึงงาน',
      cancelButtonText: 'ยกเลิก'
    }).then(async (result) => {
      if (result.isConfirmed) {
        // Optimistic update
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, rider_id: null, rider_name: null, status: 'รับงาน' } as Order : o));

        const { error } = await supabase.from('orders').update({
          rider_id: null,
          rider_name: null,
          status: 'รับงาน' // Reset status to 'รับงาน'
        }).eq('id', orderId);

        if (error) {
          toast.error('เกิดข้อผิดพลาดในการดึงงาน');
          fetchOrdersAndLocations(); // Revert
        } else {
          toast.success(`ดึงงาน #${order.order_number} สำเร็จแล้ว`);
          await supabase.from("activity_logs").insert([{
            branch_id: currentBranchId,
            user_name: adminName,
            action: "UNASSIGN_RIDER",
            details: `ดึงงานออเดอร์ #${order.order_number} จาก ${order.rider_name}`
          }]);
        }
      }
    });
  };

  const handleOpenRiderModal = async (order: Order) => {
    setRiderModalOrder(order);
    setIsRiderModalLoading(true);

    const { data: riders, error } = await supabase
      .from('profiles')
      .select('id, username')
      .eq('role', 'rider')
      .order('username', { ascending: true });

    if (error || !riders) {
      toast.error("ไม่สามารถโหลดรายชื่อไรเดอร์ได้");
      setRiderModalOrder(null);
    } else {
      setAvailableRiders(riders as RiderProfile[]);
    }
    setIsRiderModalLoading(false);
  };

  const handleSelectRider = async (selectedRider: RiderProfile) => {
    if (!riderModalOrder || !selectedRider) return;

    const orderToUpdate = riderModalOrder;
    const oldRiderName = orderToUpdate.rider_name;
    const isAssigningNew = !oldRiderName; // Check if it's a new assignment or a change

    // Close modal and reset state
    setRiderModalOrder(null);
    setAvailableRiders([]);
    setRiderModalSearch("");

    // Optimistic Update
    setOrders(prev => prev.map(o =>
      o.id === orderToUpdate.id
        ? { ...o, rider_id: selectedRider.id, rider_name: selectedRider.username, status: 'รับงาน' } as Order // Keep status as 'รับงาน'
        : o
    ));

    const { error: updateError } = await supabase.from('orders').update({
      rider_id: selectedRider.id,
      rider_name: selectedRider.username,
      status: 'รับงาน' // Ensure status is 'รับงาน'
    }).eq('id', orderToUpdate.id);

    if (updateError) {
      toast.error(`เกิดข้อผิดพลาดในการ${isAssigningNew ? 'มอบหมาย' : 'เปลี่ยน'}คนขับ`);
      fetchOrdersAndLocations(); // Revert on error
    } else {
      toast.success(`${isAssigningNew ? 'มอบหมาย' : 'เปลี่ยน'}คนขับเป็น ${selectedRider.username} สำเร็จ!`);
      
      // Log activity
      await supabase.from("activity_logs").insert([{
        branch_id: currentBranchId,
        user_name: adminName,
        action: isAssigningNew ? "ASSIGN_RIDER" : "CHANGE_RIDER",
        details: isAssigningNew
          ? `มอบหมายออเดอร์ #${orderToUpdate.order_number} ให้ ${selectedRider.username}`
          : `เปลี่ยนคนขับออเดอร์ #${orderToUpdate.order_number} จาก ${oldRiderName || 'ไม่มี'} เป็น ${selectedRider.username}`
      }]);

      // Notify new rider
      await notifyRoles(
        [selectedRider.username], 
        "✨ คุณได้รับมอบหมายงานใหม่!",
        `แอดมินได้โอนงานออเดอร์ #${orderToUpdate.order_number} ให้คุณ`,
        `/rider`
      );
    }
  };

  const handleLogoutRequest = () => {
    Swal.fire({
      title: "ต้องการออกจากระบบ?",
      text: "คุณต้องเข้าสู่ระบบใหม่ในครั้งถัดไปที่ต้องการใช้งาน",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#1e293b",
      cancelButtonColor: "#f43f5e",
      confirmButtonText: "ออกจากระบบ",
      cancelButtonText: "ยกเลิก",
    }).then(async (result) => {
      if (result.isConfirmed) {
        await supabase.auth.signOut({ scope: "local" });
        window.location.href = "/login";
      }
    });
  };

  const requestDeleteOrder = async (id: string, orderNumber: string) => {
    Swal.fire({
      title: "ย้ายลงถังขยะ?",
      text: "ออเดอร์นี้จะถูกซ่อนจากหน้าบอร์ด คุณสามารถกู้คืนได้ที่หน้าถังขยะ",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#f59e0b",
      cancelButtonColor: "#cbd5e1",
      confirmButtonText: "ย้ายลงถังขยะ",
      cancelButtonText: "ยกเลิก",
      reverseButtons: true,
    }).then(async (result) => {
      if (result.isConfirmed) {
        // ✨ Optimistic Update: ซ่อนทันที
        setOrders((prev) => prev.filter((order) => order.id !== id));
        
        supabase
          .from("orders")
          .update({ is_deleted: true, deleted_at: new Date().toISOString(), cancelled_by: "staff" })
          .eq("id", id).then(({error}) => {
            if (error) console.warn("Supabase return error but update likely succeeded:", error);
          });

        const { error: logError } = await supabase.from("activity_logs").insert([{
          branch_id: currentBranchId,
          user_name: adminName,
          action: "DELETE_ORDER",
          details: `ย้ายออเดอร์ #${orderNumber} ลงถังขยะ`
        }]);
        if (logError) {
          console.error("Failed to log order deletion:", logError);
        }

        showToast("ย้ายออเดอร์ลงถังขยะแล้ว 🗑️");
      }
    });
  };

  const pendingOrders = useMemo(() => orders.filter((o) => ["ออเดอร์ใหม่", "กำลังทำ", "รับงาน"].includes(o.status)), [orders]);

  const filteredOrders = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    return orders.filter(
      (order) =>
        // 🌟 ใส่ String(...) ครอบไว้เพื่อป้องกันแอปพังเวลาเลขบิลเป็น Number
        (String(order.order_number || "").toLowerCase()).includes(q) ||
        (String(order.address || "").toLowerCase()).includes(q) ||
        (String(order.rider_name || "").toLowerCase()).includes(q),
    );
  }, [orders, debouncedQuery]);

  // ออเดอร์ที่จบไปแล้วไม่ต้องเตือนเรื่องแก้ไขอีก
  const pendingEdits = orders.filter((o) => orderEdits[o.id] && o.status !== "ส่งแล้ว/เสร็จ");

  const handleAcknowledgeEdit = (orderId: string) => {
    const edit = orderEdits[orderId];
    if (!currentBranchId || !edit) return;
    acknowledgeOrderEdit(currentBranchId, orderId, edit);
    setOrderEdits((prev) => {
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  };

  const scrollToOrder = (orderId: string) => {
    const scroll = () =>
      document.getElementById(`order-${orderId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    if (filteredOrders.some((o) => o.id === orderId)) {
      scroll();
      return;
    }
    // การ์ดถูกคำค้นหาซ่อนไว้ → ล้างคำค้นก่อน แล้วค่อยเลื่อนไปหา
    setSearchQuery("");
    setDebouncedQuery("");
    setTimeout(scroll, 100);
  };

  // ---------------------------------------------------------------------------
  // 5. RENDER UI
  // ---------------------------------------------------------------------------

  if (!currentUser || !isMounted || !currentBranchId)
    return (
      <div
        className="min-h-screen w-full flex justify-center items-center relative transition-all duration-500 z-50"
        style={{
          backgroundColor: bgColor,
          backgroundImage: bgImage ? `url(${bgImage})` : "none",
          backgroundSize: bgOption === "repeat" ? "auto" : bgOption,
          backgroundRepeat: bgOption === "repeat" ? "repeat" : "no-repeat",
          backgroundPosition: "center",
          backgroundAttachment: "fixed",
        }}
      >
        <div className="bg-slate-900/80 backdrop-blur-xl p-8 md:p-10 rounded-4xl shadow-2xl flex flex-col items-center justify-center border border-white/10 animate-in zoom-in-95 duration-500 max-w-sm w-11/12 text-center">
          <div
            className="loader mb-4"
            style={{ "--loader-color": "#fff" } as React.CSSProperties}
          ></div>
          <p className="text-white text-sm font-bold tracking-widest mt-2 animate-pulse">
            กำลังเตรียมบอร์ด...
          </p>

          {/* 🌟 แสดงปุ่มแก้ปัญหาเมื่อโหลดค้างเกิน 6 วินาที */}
          {isLoadTimeout && (
            <div className="mt-8 flex flex-col gap-3 w-full animate-in fade-in duration-500">
              <p className="text-rose-400 text-[0.75rem] font-bold mb-1">*หากโหลดค้างนาน อาจเปิดแอปผ่าน LINE หรือเซสชั่นมีปัญหา</p>
              <button 
                onClick={() => window.location.reload()} 
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl font-black active:scale-95 transition-all text-sm flex justify-center items-center gap-2 cursor-pointer shadow-lg"
              >
                <RefreshCw size={16} /> รีเฟรชหน้าจอ
              </button>
              <button 
                onClick={async () => { 
                  await supabase.auth.signOut({ scope: "local" }); 
                  window.location.href = '/login'; 
                }} 
                className="w-full py-3.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-2xl font-black active:scale-95 transition-all text-sm flex justify-center items-center gap-2 cursor-pointer"
              >
                <LogOut size={16} /> ล็อกอินใหม่อีกครั้ง
              </button>
            </div>
          )}
        </div>
      </div>
    );
  
  // 🌟🌟🌟🌟🌟 หน้าจอแจ้งเตือนและสอนวิธีเปิด GPS สำหรับแม่ครัว 🌟🌟🌟🌟🌟
  if (currentUserRole === 'kitchen' && gpsEnabled === false) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 text-center text-slate-800 font-sans z-50 absolute inset-0">
        <div className="bg-white p-6 md:p-8 rounded-4xl shadow-2xl border border-slate-200 max-w-md w-full animate-in zoom-in-95 duration-500">
          <div className="w-20 h-20 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
            <MapPin size={40} className="text-rose-500 animate-bounce" />
          </div>
          <h2 className="text-2xl font-black mb-2 text-slate-800 tracking-tight">ระบบต้องการพิกัด GPS 📍</h2>
          <p className="text-sm text-slate-500 font-medium mb-6 leading-relaxed">
            คุณจำเป็นต้องอนุญาตตำแหน่งที่ตั้ง (Location)<br/>
            เพื่อตรวจสอบรัศมี 100 เมตรในการถ่ายรูปเข้า/ออกงานครับ
          </p>

          {/* 🌟 กล่องคำแนะนำที่อัปเดตใหม่ 🌟 */}
          <div className="bg-slate-50 rounded-3xl p-5 text-left border border-slate-200 mb-6 shadow-inner">
            <h3 className="font-black text-slate-700 text-sm mb-3 border-b border-slate-200 pb-2">🛠️ วิธีแก้ไข (ทำตามขั้นตอนนี้นะครับ)</h3>
            
            <div className="mb-4 bg-amber-50 p-3 rounded-xl border border-amber-200 text-amber-800 text-xs font-bold leading-relaxed">
              ⚠️ <span className="font-black">สำคัญ:</span> ลำดับแรก เช็คให้ชัวร์ก่อนว่าคุณได้เปิดใช้งานตำแหน่งที่ตั้ง (GPS) แล้วหรือยัง <span className="text-amber-600 font-black">&quot;หมายเหตุ: คุณต้องเปิดใช้งานตำแหน่งที่ตั้ง (GPS) บนอุปกรณ์ของคุณก่อน&quot;</span> 
            </div>

            <div className="mb-5">
              <div className="font-black text-blue-600 text-sm flex items-center gap-1.5 mb-2">
                <Globe size={16} /> ถ้าใช้ iPhone (Safari)
              </div>
              <ol className="text-xs text-slate-600 list-decimal pl-4 space-y-1.5 font-medium">
                <li>สังเกตแถบที่อยู่เว็บด้านล่าง แตะที่ตัวอักษร <span className="font-black text-slate-800">กA</span> หรือ <span className="font-black text-slate-800">aA</span></li>
                <li>เลือกเมนู <span className="font-black text-slate-800">การตั้งค่าเว็บไซต์</span> (Website Settings)</li>
                <li>ตรงคำว่าตำแหน่งที่ตั้ง ให้กดเปลี่ยนเป็น <span className="font-black text-blue-600">อนุญาต (Allow)</span></li>
              </ol>
            </div>

            <div>
              <div className="font-black text-emerald-600 text-sm flex items-center gap-1.5 mb-2">
                <Lock size={16} /> ถ้าใช้ Android (Chrome)
              </div>
              <ol className="text-xs text-slate-600 list-decimal pl-4 space-y-1.5 font-medium">
                <li>แตะที่รูป <span className="font-black text-slate-800">แม่กุญแจ 🔒</span> หรือ <span className="font-black text-slate-800">สัญลักษณ์ตั้งค่า</span> ข้างๆ ชื่อเว็บด้านบน</li>
                <li>เลือกเมนู <span className="font-black text-slate-800">สิทธิ์</span> (Permissions)</li>
                <li>กดเปิดสวิตช์อนุญาตตรงคำว่า <span className="font-black text-emerald-600">ตำแหน่ง (Location)</span></li>
              </ol>
            </div>
          </div>

          <button
            onClick={() => window.location.reload()}
            className="w-full py-4 bg-slate-800 hover:bg-slate-900 text-white rounded-2xl font-black shadow-xl shadow-slate-900/20 transition-all active:scale-95 text-base uppercase tracking-widest flex justify-center items-center gap-2"
          >
            <RefreshCw size={18} /> รีเฟรชหน้าจออีกครั้ง
          </button>
          
          <button
            onClick={handleLogoutRequest}
            className="w-full py-3 mt-3 bg-transparent text-rose-500 rounded-2xl font-bold transition-all active:scale-95 text-sm"
          >
            ออกจากระบบ
          </button>
        </div>
      </div>
    );
  }

  // 🌟 ฟังก์ชันเช็คระยะและเปิดกล้องตอกบัตร
  const handleOpenAttendanceCamera = (action: 'in' | 'out') => {
    // ถ้าไม่ใช่ Superadmin หรือ Admin ให้เช็คระยะทาง (รัศมี 100 เมตร)
    if (currentUserRole !== "superadmin" && currentUserRole !== "admin") {
      if (!myLocation) {
        showAlert("แจ้งเตือน", "กำลังค้นหาตำแหน่งของคุณ กรุณารอสักครู่...", "warning");
        return;
      }
      
      const distanceToShop = calculateDistance(myLocation.lat, myLocation.lng, SHOP_LAT, SHOP_LNG) * 1000;
      if (distanceToShop > 100) {
        showAlert(
          "อยู่ไกลจากร้านเกินไป ❌", 
          `ต้องอยู่ในรัศมี 100 เมตรจากร้านเพื่อถ่ายรูปเข้า/ออกงาน\n(ตอนนี้ห่าง ${Math.round(distanceToShop)} เมตร)`, 
          "error"
        );
        return;
      }
    }
    
    // ถ้าระยะผ่าน (หรือเป็นแอดมิน) ให้เปิดกล้องได้เลย
    setCameraAction(action);
    setShowCameraModal(true);
  };

  return (
    <div
      className={`h-screen w-full flex flex-col overflow-hidden font-sans relative transition-all duration-500 ${showDraftTray ? "pb-24" : ""}`}
      style={{
        backgroundColor: bgColor,
        backgroundImage: bgImage ? `url(${bgImage})` : "none",
        backgroundSize: bgOption === "repeat" ? "auto" : bgOption,
        backgroundRepeat: bgOption === "repeat" ? "repeat" : "no-repeat",
        backgroundPosition: "center",
        backgroundAttachment: "fixed",
      }}
    >
      {/* 🌟 Header */}
      <div className="shrink-0 p-2 pb-0 z-40">
        <div className="flex flex-col lg:flex-row justify-between items-center gap-2 mb-0 bg-white/90 backdrop-blur-xl p-2 rounded-2xl shadow-sm border border-slate-200/60">
          <div className="flex items-center gap-2 w-full lg:w-auto">
            <button
              onClick={() => setIsMenuOpen(true)}
              className="p-2 bg-slate-100 hover:bg-blue-100 rounded-xl transition-all cursor-pointer text-slate-600 hover:text-indigo-700 active:scale-95"
            >
              <Menu size={18} />
            </button>
            <h1 className="text-2xl md:text-3xl font-black text-slate-800 flex items-center whitespace-nowrap tracking-tight">
              <button
                onClick={() => window.location.reload()}
                className="flex items-center hover:opacity-70 transition-opacity cursor-pointer text-left mr-2 md:mr-3"
                title="โหลดหน้าเว็บใหม่เพื่อแก้หน้าจอค้าง"
              >
                <span className="text-blue-600">{branchName}</span>
              </button>
              <span className="text-sm md:text-base text-slate-500 font-bold border-l-2 border-slate-200 pl-2 md:pl-3 py-1 flex items-center gap-2">
                <span>
                  ทั้งหมด:{" "}
                  <span className="text-blue-600 font-black">
                    {orders.length}
                  </span>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  ค้าง:{" "}
                  <span className="text-amber-500 font-black animate-pulse">
                    {pendingOrders.length}
                  </span>
                </span>
              </span>
            </h1>

            {/* NEW: คนละครึ่ง summary */}
            {(halfPriceOrdersTotal > 0 || halfPriceOrdersPending > 0) && (
              <div className="flex items-center gap-2 text-sm md:text-base text-cyan-700 font-bold bg-cyan-50 border border-cyan-200 rounded-xl px-3 py-1.5 shadow-sm ml-0 lg:ml-4">
                คนละครึ่ง:{" "}
                <span className="text-cyan-600 font-black">
                  {halfPriceOrdersTotal}
                </span>{" "}
                {halfPriceOrdersPending > 0 && (
                  <span className="text-slate-500 font-normal ml-1">
                    (ค้าง:{" "}
                    <span className="text-cyan-600 font-black animate-pulse">
                      {halfPriceOrdersPending}
                    </span>
                    )
                  </span>
                )}
              </div>
            )}

            {/* All branches today's total for admins */}
            {(currentUserRole === 'admin' || currentUserRole === 'superadmin' || currentUserRole === 'kitchen') && allBranchesTodaysTotal > 0 && (
              <div className="flex items-center gap-2 text-sm md:text-base text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 shadow-sm ml-2">
                <Globe size={14} className="animate-pulse" />
                รวมทุกสาขา:{" "}
                <span className="text-rose-600 font-black">
                  {allBranchesTodaysTotal}
                </span>
              </div>
            )}

          </div>

          <div className="flex flex-col sm:flex-row items-center w-full lg:w-auto gap-2">
            <div className="relative w-full sm:w-auto">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาบิล, ที่อยู่, ไรเดอร์..."
                className="w-full sm:w-48 md:w-64 bg-white border-slate-300 border-2 rounded-xl py-1.5 pl-9 pr-3 text-sm font-bold text-slate-800 transition-all duration-300 hover:border-slate-400 focus:bg-white focus:shadow-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none placeholder-slate-400 shadow-sm"
              />
            </div>
            
            {(currentUserRole === "admin" || currentUserRole === 'superadmin' ) && (
              <button
                onClick={() => setShowRiderMap(true)}
                className="w-full sm:w-auto px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 text-sm font-bold rounded-xl hover:bg-indigo-100 transition-all duration-300 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
              >
                <MapViewIcon size={14} className="animate-pulse" /> พิกัดไรเดอร์
              </button>
            )}

            {(currentUserRole === "admin" || currentUserRole === 'superadmin') && (
              <button
                onClick={openCreateModal}
                className="w-full sm:w-auto px-4 py-1.5 bg-blue-600 text-white text-sm font-bold rounded-xl hover:bg-blue-700 hover:shadow-lg transition-all duration-300 cursor-pointer active:scale-95 shadow-md"
              >
                + สร้างออเดอร์
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 🌟 Sidebar Menu */}
      {isMenuOpen && (
        <div className="fixed inset-0 flex z-50">
          <div
            className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm animate-in fade-in duration-300"
            onClick={() => setIsMenuOpen(false)}
          ></div>
          <div className="relative w-80 bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-left duration-300 z-10 rounded-r-4xl overflow-hidden">
            <div className="bg-linear-to-br from-blue-600 to-indigo-800 p-8 text-white relative">
              <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-bl-full pointer-events-none"></div>
              <button
                onClick={() => setIsMenuOpen(false)}
                className="absolute top-6 right-6 p-2 bg-white/10 rounded-full hover:bg-white/20 transition-all cursor-pointer backdrop-blur-md active:scale-90"
              >
                <X size={18} />
              </button>
              <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center mb-5 text-2xl font-black uppercase shadow-inner border border-white/30">
                {adminName.charAt(0)}
              </div>
              <h2 className="font-black text-2xl mb-1 tracking-tight">
                {adminName}
              </h2>
              <p className="text-blue-200 text-sm font-bold tracking-wide flex items-center">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 mr-2 shadow-md shadow-emerald-400"></span>{" "}
                {currentUserRole === "admin"
                  ? "ผู้ดูแลระบบ (ADMIN)"
                  : currentUserRole === "superadmin"
                  ? "ผู้ดูแลระบบระดับสูง (SUPERADMIN)"
                  : "แม่ครัว (KITCHEN)"}
              </p>
            </div>
            <div className="flex-1 p-5 space-y-3 overflow-y-auto thin-scrollbar">
              
              {/* ATTENDANCE BUTTONS */}
              {currentUserRole === 'kitchen' && (
                <>
                  {activeAttendance ? (
                    <button onClick={() => { setIsMenuOpen(false); setCameraAction('out'); setShowCameraModal(true); }} className="w-full py-3 mb-2 bg-rose-100 text-rose-600 rounded-xl text-sm font-black shadow-sm border border-rose-200 active:scale-95 transition-all cursor-pointer flex justify-center items-center">
                      <LogOut size={16} className="mr-2" /> ออกงาน
                    </button>
                  ) : (
                    <button onClick={() => { setIsMenuOpen(false); setCameraAction('in'); setShowCameraModal(true); }} className="w-full py-3 mb-2 bg-emerald-100 text-emerald-600 rounded-xl text-sm font-black shadow-sm border border-emerald-200 active:scale-95 transition-all cursor-pointer flex justify-center items-center">
                      <Clock size={16} className="mr-2" /> เข้างาน
                    </button>
                  )}
                  <div className="h-px bg-slate-100 my-2"></div>
                </>
              )}

              <button
                onClick={() => { setIsMenuOpen(false); setShowAppStock(true); }}
                className="w-full flex items-center p-4 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 rounded-2xl transition-all font-bold border border-transparent hover:border-emerald-100 group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                  <Smartphone size={20} className="text-emerald-600" />
                </div>
                แอป Delivery: เมนูหมด / ปิดร้าน
              </button>

              {(currentUserRole === "admin" || currentUserRole === "superadmin") && (
                <Link
                  href="/home"
                  prefetch={false}
                  className="w-full flex items-center p-4 text-slate-600 hover:bg-rose-50 hover:text-rose-700 rounded-2xl transition-all font-bold border border-transparent hover:border-rose-100 group"
                >
                  <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                    <Store size={20} className="text-rose-600" />
                  </div>
                  กลับหน้าเลือกสาขา
                </Link>
              )}

              <Link
                href="/schedule"
                prefetch={false}
                className="w-full flex items-center p-4 text-slate-600 hover:bg-teal-50 hover:text-teal-700 rounded-2xl transition-all font-bold border border-transparent hover:border-teal-100 group"
              >
                <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                  <Calendar size={20} className="text-teal-600" />
                </div>
                ตารางงาน (Schedule)
              </Link>

              <div className="h-px bg-slate-100 my-2"></div>
              {(currentUserRole === "admin" || currentUserRole === "superadmin") && (
                <Link
                  href="/expenses"
                  prefetch={false}
                  className="w-full flex items-center p-4 text-slate-600 hover:bg-rose-50 hover:text-rose-700 rounded-2xl transition-all font-bold border border-transparent hover:border-rose-100 group"
                >
                  <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                    <ReceiptText size={20} className="text-rose-600" />
                  </div>
                  บันทึกรายจ่าย
                </Link>
              )}

              <Link
                href={`/board/${branchSlug}/cash`}
                prefetch={false}
                className="w-full flex items-center p-4 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 rounded-2xl transition-all font-bold border border-transparent hover:border-emerald-100 group"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                  <Banknote size={20} className="text-emerald-600" />
                </div>
                เคลียร์ยอดเงินสด (ไรเดอร์)
              </Link>
              
              <div className="h-px bg-slate-100 my-2"></div>
              {(currentUserRole === "admin" || currentUserRole === "superadmin") && (
                <>
              <Link
                href="/history"
                prefetch={false}
                className="w-full flex items-center p-4 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 rounded-2xl transition-all font-bold border border-transparent hover:border-indigo-100 group"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                  <History size={20} className="text-indigo-600" />
                </div>
                ประวัติงาน (History)
              </Link>

              <div className="h-px bg-slate-100 my-2"></div>
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  setIsGalleryOpen(true);
                }}
                className="flex items-center gap-6 p-4 w-full text-left rounded-xl hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 transition-colors font-bold group cursor-pointer"
              >
                <div className="w-8 h-8 bg-slate-100 group-hover:bg-indigo-100 rounded-lg flex items-center justify-center transition-colors">
                  <ImagePlus
                    size={20}
                    className="text-slate-500 group-hover:text-indigo-600"
                  />
                </div>
                <div>
                  <div className="text-l font-black">คลังรูปภาพสาขา</div>
                  <div className="text-[0.9375rem] text-slate-400 font-bold uppercase tracking-widest">
                    Branch Gallery
                  </div>
                </div>
              </button>
              <div className="h-px bg-slate-100 my-2"></div>

              <Link
                href="/dorms"
                className="flex items-center gap-6 p-4 w-full text-left rounded-xl hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 transition-colors font-bold group"
              >
                <div className="w-8 h-8 bg-slate-100 group-hover:bg-indigo-100 rounded-lg flex items-center justify-center transition-colors">
                  <MapPin
                    size={20}
                    className="text-slate-500 group-hover:text-indigo-600"
                  />
                </div>
                <div>
                  <div className="text-l font-black">ที่ปักหมุด</div>
                  <div className="text-[0.9375rem] text-slate-400 font-bold uppercase tracking-widest">
                    ฐานข้อมูลหอพัก
                  </div>
                </div>
              </Link>
              </>
              )}
              <div className="h-px bg-slate-100 my-2"></div>

              {(currentUserRole === "admin" || currentUserRole === "superadmin") && (
                <>
                  <Link href={`/board/${branchSlug}/dashboard`} prefetch={false} className="w-full flex items-center p-4 text-slate-600 hover:bg-blue-50 hover:text-blue-700 rounded-2xl transition-all font-bold border border-transparent hover:border-blue-100 group">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform"><LayoutDashboard size={20} className="text-blue-600" /></div>สถิติประจำสาขานี้
                  </Link>
                  
                  <div className="h-px bg-slate-100 my-2"></div>
                  <Link
                    href="/menus"
                    prefetch={false}
                    className="w-full flex items-center p-4 text-slate-600 hover:bg-pink-50 hover:text-pink-700 rounded-2xl transition-all font-bold border border-transparent hover:border-pink-100 group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-pink-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                      <Utensils size={20} className="text-pink-600" />
                    </div>
                    จัดการเมนูและราคา
                  </Link>
                  <div className="h-px bg-slate-100 my-2"></div>
                  <Link
                    href="/setting"
                    prefetch={false}
                    className="w-full flex items-center p-4 text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-2xl transition-all font-bold cursor-pointer border border-transparent hover:border-slate-200 group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform group-hover:rotate-45">
                      <Settings size={20} className="text-slate-600" />
                    </div>
                    ตั้งค่าระบบ
                  </Link>
                  <div className="h-px bg-slate-100 my-2"></div>
                  <Link
                    href={`/board/${branchSlug}/logs`}
                    prefetch={false}
                    className="w-full flex items-center p-4 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 rounded-2xl transition-all font-bold border border-transparent hover:border-indigo-100 group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                      <ClipboardList size={20} className="text-indigo-600" />
                    </div>
                    ประวัติการทำงาน (Logs)
                  </Link>

                  <div className="h-px bg-slate-100 my-2"></div>
                  <Link
                    href={`/board/${branchSlug}/trash`}
                    prefetch={false}
                    className="w-full flex items-center p-4 text-slate-600 hover:bg-rose-50 hover:text-rose-700 rounded-2xl transition-all font-bold border border-transparent hover:border-rose-100 group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center mr-4 group-hover:scale-110 transition-transform">
                      <Trash2 size={20} className="text-rose-600" />
                    </div>
                    ถังขยะ (Recycle Bin)
                  </Link>
                </>
              )}

              <div className="h-px bg-slate-100 my-2"></div>
              <div className="flex flex-col gap-2">
                <span className="text-[0.8125rem] font-bold text-slate-500 px-1.5">ขนาดตัวอักษร (เครื่องนี้)</span>
                <div className="bg-slate-50 rounded-2xl border border-slate-100">
                  <FontScalePicker app="board" />
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-100 bg-slate-50">
              <button
                onClick={handleLogoutRequest}
                className="w-full flex items-center justify-center p-4 text-slate-500 bg-white border border-slate-200 hover:bg-slate-800 hover:text-white hover:border-slate-800 rounded-2xl transition-all duration-300 font-black cursor-pointer shadow-sm active:scale-95 group/logout"
              >
                <LogOut
                  size={18}
                  className="mr-2 group-hover/logout:-translate-x-1 transition-transform duration-300"
                />{" "}
                ออกจากระบบ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 Rider Map Modal */}
      {showAppStock && <AppStockPanel onClose={() => setShowAppStock(false)} />}

      {showRiderMap && !!currentBranchId && (currentUserRole === "admin" || currentUserRole === "superadmin" || currentUserRole === "kitchen") && (
        <RiderLiveMapModal
          isLoaded={isLoaded}
          center={defaultMapCenter}
          now={currentTime}
          onClose={() => setShowRiderMap(false)}
        />
      )}

      {/* 🌟 KANBAN BOARD */}
      <div className="flex-1 p-2 md:p-4 overflow-y-auto z-10 flex flex-col">
        
        {/* ✏️ แถบรวมออเดอร์ที่ถูกแก้และยังไม่รับทราบ — กดเลขเพื่อเลื่อนไปที่การ์ด */}
        {pendingEdits.length > 0 && !(currentUserRole === "kitchen" && !activeAttendance) && (
          <div className="shrink-0 mx-2 mb-2 p-2.5 rounded-2xl bg-amber-400 text-slate-900 shadow-lg flex flex-wrap items-center gap-2">
            <span className="font-black text-base">✏️ มีออเดอร์ถูกแก้ไข {pendingEdits.length} ใบ:</span>
            {pendingEdits.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => scrollToOrder(o.id)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-50 font-black text-base shadow-sm cursor-pointer active:scale-95 transition-all"
              >
                {String(o.order_number).startsWith("#") ? o.order_number : `#${o.order_number}`}
              </button>
            ))}
          </div>
        )}

        {/* ATTENDANCE CHECK */}
        {currentUserRole === 'kitchen' && !activeAttendance ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center bg-white/30 backdrop-blur-md rounded-3xl border border-white/40 shadow-xl animate-in fade-in duration-500 m-2">
              <div className="w-24 h-24 bg-rose-50 rounded-full flex items-center justify-center mb-6 shadow-inner border border-rose-100">
                <Camera size={40} className="text-rose-500" />
              </div>
              <h3 className="text-slate-800 font-black mb-2 text-2xl tracking-tight">ยังไม่ได้ถ่ายรูปเข้างาน</h3>
              <p className="text-base text-slate-500 font-medium mb-8 leading-relaxed">
                ต้องถ่ายรูปเซลฟี่เพื่อเข้างานก่อน<br/>จึงจะมองเห็นกระดานออเดอร์ได้ครับ 📸
              </p>
              <button 
                onClick={() => handleOpenAttendanceCamera('in')} 
                className="w-full max-w-xs py-5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl font-black shadow-lg shadow-emerald-500/30 active:scale-95 transition-all text-lg cursor-pointer flex items-center justify-center gap-2"
              >
                <Camera size={20}/> ถ่ายรูปเข้างาน
              </button>
          </div>
        ) : orders.length === 0 && !searchQuery ? (
          <div className="flex flex-col items-center justify-center h-full bg-white/30 backdrop-blur-md rounded-3xl border border-white/40 shadow-xl animate-in fade-in duration-500 m-2">
            <div
              className="w-28 h-28 bg-white/50 text-blue-600 rounded-full flex items-center justify-center mb-8 shadow-inner border border-white/60"
              style={{ animation: "spin 10s linear infinite" }}
            >
              <Sun size={56} />
            </div>
            <h2 className="text-4xl font-black text-slate-800 mb-3 tracking-tight drop-shadow-sm">
              เริ่มต้นวันใหม่! 🌤️
            </h2>
            <p className="text-slate-700 font-bold mb-10 text-center max-w-md leading-relaxed drop-shadow-sm">
              กระดานว่างเปล่าพร้อมรับออเดอร์สำหรับวันนี้แล้ว
              <br />
              {(currentUserRole === "admin" || currentUserRole === "superadmin")
                ? "กดปุ่มด้านล่างเพื่อเริ่มเปิดออเดอร์แรกของวันได้เลยครับ"
                : "รอรับออเดอร์จากหน้าร้านเพื่อเริ่มทำอาหารครับ"}
            </p>
            {(currentUserRole === "admin" || currentUserRole === "superadmin") && (
              <button
                onClick={openCreateModal}
                className="px-10 py-5 bg-blue-600 text-white font-black rounded-4xl hover:bg-blue-700 hover:-translate-y-1 transition-all duration-300 flex items-center cursor-pointer tracking-wider uppercase text-base active:scale-95 shadow-lg shadow-blue-500/50"
              >
                <ClipboardCheck size={22} className="mr-3" /> เปิดร้าน /
                สร้างออเดอร์แรก
              </button>
            )}
          </div>
        ) : (
                    <div
                  ref={scrollContainerRef}
                  className={`flex-1 overflow-x-auto overflow-y-auto thin-scrollbar pb-6 pt-2 px-2 flex items-start gap-4 md:gap-5 ${isDraggingBoard ? "cursor-grabbing select-none" : "cursor-grab"}`}
                  onMouseDown={(e) => {
  const target = e.target as HTMLElement;
  
  // ป้องกันการลากกระดาน ถ้าผู้ใช้ตั้งใจจะคลิกปุ่ม พิมพ์ข้อความ ดูรูปภาพ หรือจับหัวการ์ดเพื่อสลับตำแหน่ง
  if (target.closest('button, a, input, textarea, select, img')) {
    return;
  }

  setIsDraggingBoard(true);
  setStartDragX(e.pageX - (scrollContainerRef.current?.offsetLeft || 0));
  setScrollDragLeft(scrollContainerRef.current?.scrollLeft || 0);
}}
                  onMouseLeave={() => setIsDraggingBoard(false)}
                  onMouseUp={() => setIsDraggingBoard(false)}
                  onMouseMove={(e) => {
                    if (!isDraggingBoard || !scrollContainerRef.current) return;
                    e.preventDefault();
                    const x = e.pageX - (scrollContainerRef.current.offsetLeft || 0);
                    const walk = (x - startDragX) * 1.5;
                    scrollContainerRef.current.scrollLeft = scrollDragLeft - walk;
                  }}
                >
                  {filteredOrders.map((order, _index) => (
                        <div
                          key={order.id}
                          id={`order-${order.id}`}
                          // 🌟 ใช้ currentTime แทน new Date().getTime()
                            className={`shrink-0 flex flex-col transition-all duration-300 ${isCompact ? "w-48 md:w-56" : "w-72 md:w-80"} ${                            ((order.status === "ออเดอร์ใหม่" || order.status === "กำลังทำ") && Math.floor((currentTime - new Date(order.created_at || 0).getTime()) / 60000) >= 5) ||
                            (currentUserRole !== "kitchen" && order.status === "รับงาน" && Math.floor((currentTime - new Date(order.created_at || 0).getTime()) / 60000) >= 35)  ? "rounded-3xl animate-border-blink" 
                            : ""
                          }`}
                        >
                          <OrderCard
                            order={order}
                            isCompact={isCompact}
                            isUpdating={updatingOrders.has(order.id)}
                            userRole={currentUserRole}
                            edit={order.status === "ส่งแล้ว/เสร็จ" ? undefined : orderEdits[order.id]}
                            onAcknowledgeEdit={handleAcknowledgeEdit}
                            onEdit={openEditModal}
                            onStart={handleStartOrder}
                            onFinish={handleFinishOrder}
                            onViewDetails={() => {
                              setSelectedViewOrder(order);
                              setShowContactInfo(false);
                            }}
                            onViewImages={(urls, startIndex) =>
                              setImageGallery({ urls, startIndex })
                            }
                            onDelete={(id) => requestDeleteOrder(id, order.order_number)}
                            onChangeStatusRequest={(orderInfo) =>
                              setStatusModal({ isOpen: true, order: orderInfo })
                            }
                            onUnassignRider={handleUnassignRider}
                            onChangeRider={handleOpenRiderModal}
                            onAssignRider={handleOpenRiderModal}

                            // 🌟 NEW: ฟังก์ชันรับไฟล์สลิปที่โดนลากมาหยอดใส่การ์ด
                            onSlipDrop={async (orderId, file) => {
                              const targetOrder = orders.find(o => o.id === orderId);
                              if (targetOrder?.job_type === 'shopee') {
                                toast.error("งาน Shopee ไม่ต้องอัปโหลดสลิป");
                                return;
                              }
                              if (targetOrder?.payment_method !== 'โอน') {
                                toast.error("อัปโหลดสลิปได้เฉพาะการชำระเงินแบบ 'โอน' เท่านั้น");
                                return;
                              }
                              const loadingToast = toast.loading("กำลังอัปโหลดสลิป...");
                              let newSlipUrl: string;
                              try {
                                newSlipUrl = await uploadMedia(file, "slip");
                              } catch {
                                toast.dismiss(loadingToast);
                                toast.error("อัปโหลดสลิปไม่สำเร็จ ❌");
                                return;
                              }

                              const updatedSlips = targetOrder?.slip_image ? `${targetOrder.slip_image},${newSlipUrl}` : newSlipUrl;

                              // อัปเดตหน้าจอทันที
                              setOrders(prev => prev.map(o => o.id === orderId ? { ...o, slip_image: updatedSlips } : o));
                              toast.dismiss(loadingToast);
                              toast.success("แนบสลิปเรียบร้อย! 📸");

                              // บันทึกลง DB แบบเงียบๆ
                              supabase.from("orders").update({ slip_image: updatedSlips }).eq("id", orderId).then(({error}) => {
                                if(error) fetchOrdersAndLocations(); // โหลดใหม่ถ้ามีปัญหา
                              });
                            }}
                          />
                        </div>
                  ))}
                </div>
        )}
      </div>

      {/* 🗂️ ใบสร้างออเดอร์ที่พับเก็บไว้ (ซ่อนตอนแก้ออเดอร์เดิม ไม่ให้สลับใบทับงานที่แก้ค้าง) */}
      {showDraftTray && (
        <OrderDraftTray
          drafts={drafts}
          now={currentTime}
          aboveForm={isModalOpen && !editingId}
          disabled={isUploading || (isModalOpen && !!editingId)}
          onResume={resumeDraft}
          onDiscard={discardDraft}
          onNew={openNewFromTray}
        />
      )}

      {/* 🌟 Create / Edit Order Modal (Dark Theme & Calculator) */}
      {isModalOpen && (
        <div className={`fixed ${showDraftTray ? "inset-x-0 top-0 bottom-24" : "inset-0"} bg-slate-900/60 flex items-center justify-center p-4 animate-in fade-in duration-200 backdrop-blur-sm z-50`}>
          <div className={`w-full max-w-7xl flex gap-4 ${showDraftTray ? "h-full" : "h-[90vh]"}`}>
            
            {/* 🌟 Left Pane: Menu Search + Full Calculator */}
            <div className="hidden lg:flex flex-col w-[28%] bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 border border-slate-800 rounded-4xl h-full">
              <div className="p-6 border-b border-slate-800 bg-slate-900/90 backdrop-blur-xl shrink-0 space-y-4">
                <div>
                  <h3 className="text-xl font-black text-white tracking-tight flex items-center gap-2 mb-2">
                    <Search className="text-rose-500" size={24} />
                    ค้นหาเมนู
                  </h3>
                  <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
                    <input
                      type="text"
                      placeholder="พิมพ์ชื่อเมนู..."
                      className="w-full bg-slate-800 border border-slate-700 p-3 pl-11 rounded-2xl text-sm outline-none focus:ring-2 focus:ring-rose-500/50 focus:border-rose-500 transition-all font-bold text-white placeholder-slate-500"
                      value={menuModalSearchQuery}
                      onChange={(e) => setMenuModalSearchQuery(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto thin-scrollbar p-4 space-y-3">
                {allBranchMenus
                  .filter(m => m.menu_name.toLowerCase().includes(menuModalSearchQuery.toLowerCase()))
                  .slice(0, 30)
                  .map(menu => (
                    <div
                      key={menu.id}
                      className="bg-slate-800/50 border border-slate-700/50 p-3 rounded-2xl flex justify-between items-center hover:bg-slate-800 transition-colors cursor-pointer group"
                      onClick={() => {
                        const currentMenuText = formData.menu.trim();
                        const newMenuText = currentMenuText ? `${currentMenuText}\n- ${menu.menu_name} 1` : `- ${menu.menu_name} 1`;
                        setFormData({
                          ...formData,
                          menu: newMenuText
                        });
                        toast.success(`เพิ่ม ${menu.menu_name} ลงในออเดอร์`);
                      }}
                    >
                      <span className="font-bold text-slate-200 text-sm group-hover:text-rose-400 transition-colors">{menu.menu_name}</span>
                      <span className="font-black text-rose-400">฿{menu.price}</span>
                    </div>
                  ))}
                {allBranchMenus.filter(m => m.menu_name.toLowerCase().includes(menuModalSearchQuery.toLowerCase())).length === 0 && (
                  <div className="text-center text-slate-500 font-bold py-10 text-sm">ไม่พบเมนู</div>
                )}
              </div>

              {/* 🌟 Full calculator area (Sticky Bottom) */}
              <div className="p-4 border-t border-slate-800 bg-slate-900 shrink-0">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2 text-slate-300 font-black uppercase tracking-wide text-xs">
                    <Calculator size={16} className="text-blue-400" />
                    เครื่องคิดเลข
                  </div>
                </div>
                <div className="bg-slate-800 border border-slate-700 p-3 rounded-2xl">
                  <input
                    type="text"
                    placeholder="พิมพ์สูตรหรือใช้ปุ่ม"
                    className="w-full bg-slate-900 border border-slate-700 p-3 rounded-2xl text-sm outline-none text-white font-black placeholder-slate-500"
                    value={calcInput}
                    onChange={(e) => setCalcInput(e.target.value)}
                  />
                  <div className="text-slate-400 text-xs mt-2 flex justify-between">
                    <span>ผลลัพธ์:</span>
                    <span className="font-black text-white text-sm">{calcResult}</span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 mt-3">
                    <button type="button" className="py-2 bg-rose-500/20 hover:bg-rose-500/40 text-rose-400 rounded-lg font-black transition-colors" onClick={() => setCalcInput('')}>C</button>
                    <button type="button" className="py-2 bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/40 rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '/')}>/</button>
                    <button type="button" className="py-2 bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/40 rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '*')}>*</button>
                    <button type="button" className="py-2 bg-amber-500/20 hover:bg-amber-500/40 text-amber-400 rounded-lg font-black transition-colors" onClick={() => setCalcInput(prev => prev.slice(0, -1))}>⌫</button>

                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '7')}>7</button>
                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '8')}>8</button>
                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '9')}>9</button>
                    <button type="button" className="py-2 bg-indigo-500/40 text-indigo-200 hover:bg-indigo-500/60 rounded-lg font-black text-2xl row-span-3 flex justify-center items-center shadow-inner" onClick={() => setCalcInput(prev => prev + '+')}>+</button>

                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '4')}>4</button>
                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '5')}>5</button>
                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '6')}>6</button>

                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '1')}>1</button>
                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '2')}>2</button>
                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '3')}>3</button>

                    <button type="button" className="col-span-2 py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '0')}>0</button>
                    <button type="button" className="py-2 bg-slate-700/50 hover:bg-slate-600 text-white rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '.')}>.</button>
                    <button type="button" className="py-2 bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/40 rounded-lg font-black" onClick={() => setCalcInput(prev => prev + '-')}>-</button>

                    <button type="button" className="col-span-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-black shadow-md mt-1" onClick={() => {
                        try {
                          const sanitized = calcInput.replace(/[^0-9+\-*/().]/g, '');
                          if (!sanitized) return;
                          const result = Function('"use strict";return (' + sanitized + ')')();
                          setCalcInput(String(result));
                        // eslint-disable-next-line @typescript-eslint/no-unused-vars
                        } catch (err) { toast.error('รูปแบบการคำนวณไม่ถูกต้อง'); }
                      }}>=</button>
                  </div>
                </div>
              </div>
            </div>

            {/* 🌟 Center Pane: Order Form */}
            <div className="flex-1 lg:w-[42%] bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 border border-slate-800 thin-scrollbar rounded-4xl h-full pb-10 overflow-y-auto">
              <div className="flex justify-between items-center p-6 border-b border-slate-800 bg-slate-900/90 backdrop-blur-xl sticky top-0 z-10">
              <h3 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
                <ClipboardCheck className="text-blue-500" />
                {editingId ? "แก้ไขออเดอร์ 📝" : "สร้างออเดอร์ใหม่ ✨"}
              </h3>
              <div className="flex items-center gap-2">
                {!editingId && (
                  <button
                    type="button"
                    onClick={foldForm}
                    disabled={isUploading}
                    aria-label="พับเก็บไว้"
                    title="พับเก็บไว้"
                    className="bg-amber-400 hover:bg-amber-300 text-slate-900 p-2.5 rounded-xl transition-all cursor-pointer active:scale-90 disabled:opacity-50"
                  >
                    <Minus size={20} strokeWidth={4} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={requestCloseForm}
                  aria-label="ปิดฟอร์ม"
                  className="text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 p-2 rounded-xl transition-all cursor-pointer hover:rotate-90 duration-300 active:scale-90"
                >
                  <X size={20} strokeWidth={3} />
                </button>
              </div>
            </div>

            <form
              id="orderForm"
              onSubmit={handleSubmitOrder}
              className="p-4 space-y-2 bg-slate-900"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[0.75rem] font-black text-slate-400 mb-1 tracking-wide uppercase">
                    ออเดอร์ (ร้าน) *
                  </label>
                  <input
                    className="w-full bg-blue-900 border border-blue-700 p-2.5 rounded-xl text-base outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-500 transition-all font-bold text-white placeholder-blue-300 shadow-sm"
                    value={formData.order_number}
                    onChange={(e) =>
                      setFormData({ ...formData, order_number: e.target.value })
                    }
                    placeholder="พิมพ์หรือปล่อยว่างเพื่อรันอัตโนมัติ"
                    required={formData.job_type === "ร้าน"}
                  />
                </div>
                <div>
                  <label className="block text-[0.75rem] font-black text-slate-400 mb-1 tracking-wide uppercase">
                    ประเภทงาน
                  </label>
                  <select
                    className="w-full bg-purple-900 border border-purple-700 p-2.5 rounded-xl text-base outline-none focus:ring-2 focus:ring-purple-600 focus:border-purple-500 transition-all cursor-pointer font-bold text-white shadow-sm"
                    value={formData.job_type}
                    onChange={(e) => {
                      setFormData({ ...formData, job_type: e.target.value });
                    }}
                  >
                    <option value="ร้าน">🍽️ งานร้าน</option>
                    <option value="shopee">🧡 Shopee</option>
                  </select>
                </div>
              </div>

              {formData.job_type !== "shopee" && (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-1">
                      <label className="block text-[0.75rem] font-black text-slate-400 mb-1 tracking-wide uppercase">
                        แหล่งที่มา (เพจ)
                      </label>
                      <select
                        required
                        className="w-full bg-amber-900 border border-amber-700 p-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-500 transition-all cursor-pointer font-bold text-white shadow-sm"
                        value={formData.contact_source}
                        onChange={(e) => {
                          setFormData({
                            ...formData,
                            contact_source: e.target.value,
                          });
                        }}
                      >
                        <option value="" disabled>เลือกแหล่งที่มา...</option>
                        {contactSources.length > 0 ? (
                          contactSources.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))
                        ) : (
                          <option value="" disabled>ไม่พบข้อมูล</option>
                        )}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className="flex text-[0.75rem] font-black text-slate-400 mb-1 tracking-wide uppercase items-center">
                        <Lock size={12} className="mr-1" /> ลิ้งค์ติดต่อ
                        (ซ่อนเป็นความลับ)
                      </label>
                      <input
                        type="text"
                        required
                        className="w-full bg-emerald-900 border border-emerald-700 p-2.5 rounded-xl text-base outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-500 transition-all font-bold text-white placeholder-emerald-300 shadow-sm"
                        value={formData.contact_link}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            contact_link: e.target.value,
                          })
                        }
                        placeholder="เช่น https://www.facebook.com/customer"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="block text-sm font-black text-slate-400 tracking-wide uppercase">
                    รายการอาหาร / เมนู
                  </label>
                  <Link
                    href="/menus"
                    target="_blank"
                    className="flex items-center gap-1 px-3 py-1.5 bg-blue-600/20 border border-blue-500/50 text-blue-400 rounded-lg text-xs font-black shadow-md hover:bg-blue-600/30 transition-all cursor-pointer active:scale-95"
                  >
                    <Plus size={14} />
                    เพิ่มเมนูใหม่
                  </Link>
                </div>
                <textarea
                  rows={2}
                  required
                  className="w-full bg-rose-900 border border-rose-700 p-2.5 rounded-xl text-base outline-none focus:ring-2 focus:ring-rose-600 focus:border-rose-500 transition-all resize-none font-bold leading-relaxed text-white placeholder-rose-300 shadow-sm"
                  value={formData.menu}
                  onChange={(e) => {
                    setFormData({ ...formData, menu: e.target.value });
                  }}
                  placeholder={"พิมพ์คีย์เวิร์ด เช่น\n- กะเพราหมูกรอบ 2\n- ชาเขียว 1\nแล้วจะมีเมนูด้านล่างมาให้เลือก"}
                />
                
                <div className="flex overflow-x-auto gap-2 mt-2 pb-2 thin-scrollbar snap-x">
                  {(() => {
                    const lines = formData.menu.split('\n');
                    const currentLine = lines[lines.length - 1] || "";
                    const searchKeyword = currentLine.replace(/[0-9]/g, '').trim().toLowerCase();

                    let currentMenus = allBranchMenus;

                    if (searchKeyword) {
                      const matched = currentMenus.filter(m => m.menu_name.toLowerCase().includes(searchKeyword));
                      if (matched.length > 0) currentMenus = matched; 
                    }

                    return currentMenus.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          const newLines = [...lines];
                          if (searchKeyword) {
                            newLines[newLines.length - 1] = item.menu_name + " 1"; 
                          } else {
                            if (newLines[newLines.length - 1].trim() === "") {
                              newLines[newLines.length - 1] = item.menu_name + " 1";
                            } else {
                              newLines.push(item.menu_name + " 1");
                            }
                          }
                          
                          const newMenuText = newLines.join('\n');
                          setFormData({ ...formData, menu: newMenuText });
                        }}
                        className={`shrink-0 snap-start text-[0.75rem] font-black px-3 py-1.5 border rounded-lg transition-all active:scale-95 shadow-sm cursor-pointer whitespace-nowrap ${
                          searchKeyword && item.menu_name.toLowerCase().includes(searchKeyword)
                            ? "bg-blue-900 border-blue-500 text-blue-300 ring-1 ring-blue-500/50" 
                            : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        {searchKeyword && item.menu_name.toLowerCase().includes(searchKeyword) ? "✨ แนะนำ: " : "+ "} 
                        {item.menu_name} (฿{item.price})
                      </button>
                    ));
                  })()}
                </div>

                {formData.job_type !== "shopee" && (
                  <button
                    type="button"
                    aria-pressed={hasDrink}
                    onClick={() => setDrinkOverride(!hasDrink)}
                    className={`mt-1 w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                      hasDrink ? "bg-sky-500/15 border-sky-400 text-sky-100" : "bg-slate-800/60 border-slate-700 text-slate-300"
                    }`}
                  >
                    <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${hasDrink ? "bg-sky-500 text-white" : "bg-slate-700 text-slate-400"}`}>
                      <CupSoda size={22} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-base font-black">มีน้ำ: {hasDrink ? "เปิด" : "ปิด"}</span>
                      <span className={`block text-xs font-bold ${hasDrink ? "text-sky-300" : "text-slate-500"}`}>
                        {drinkOverride !== null
                          ? "เลือกเองแล้ว (ไรเดอร์จะเห็นป้ายเตือนถ้าเปิด)"
                          : drinkWord
                            ? `ระบบเปิดให้ เพราะเจอคำว่า "${drinkWord}" — กดเพื่อปิดถ้าไม่ใช่`
                            : "ไม่เจอเครื่องดื่มในเมนู — กดเพื่อเปิดเอง"}
                      </span>
                    </span>
                    <span className={`relative w-11 h-6 shrink-0 rounded-full transition-colors ${hasDrink ? "bg-sky-500" : "bg-slate-600"}`}>
                      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${hasDrink ? "left-5.5" : "left-0.5"}`} />
                    </span>
                  </button>
                )}

              </div>

              <div className="pt-1">
                <label className="block text-[0.75rem] font-black text-slate-400 mb-1 tracking-wide uppercase">
                  แนบรูปภาพ (หลายรูปได้)
                </label>
                {(existingImages.length > 0 || imagePreviews.length > 0) && (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {existingImages.map((url, i) => (
                      <div
                        key={`exist-${i}`}
                        className="relative w-12 h-12 rounded-lg overflow-hidden shadow-sm border border-slate-700 group"
                      >
                        <Image
                          src={mediaUrl(url)}
                          fill
                          sizes="48px"
                          className="object-cover"
                          alt="Existing"
                        />
                        <button
                          type="button"
                          onClick={() => removeExistingImage(i)}
                          className="absolute top-1 right-1 bg-rose-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <X size={10} strokeWidth={3} />
                        </button>
                      </div>
                    ))}
                    {imagePreviews.map((url, i) => (
                      <div
                        key={`new-${i}`}
                        className="relative w-12 h-12 rounded-lg overflow-hidden shadow-sm border-2 border-blue-500 border-dashed group"
                      >
                        <Image
                          src={mediaUrl(url)}
                          fill
                          sizes="48px"
                          className="object-cover opacity-80"
                          alt="New"
                        />
                        <button
                          type="button"
                          onClick={() => removeNewImage(i)}
                          className="absolute top-1 right-1 bg-rose-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <X size={10} strokeWidth={3} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div
                  tabIndex={0}
                  onDrop={handleDropImage}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onPaste={handlePasteImage}
                  className="border border-dashed border-slate-600 rounded-xl p-2.5 hover:border-blue-500 hover:bg-slate-800/80 transition-all bg-slate-800 flex flex-row items-center justify-center gap-2 cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <ImagePlus className="text-slate-400 shrink-0" size={18} strokeWidth={2} />
                  <div className="text-left flex-1 flex items-center gap-2">
                    <div className="font-bold text-slate-300 text-xs">ลากไฟล์ลงตรงนี้ หรือ</div>
                    <label htmlFor="file-upload" className="text-xs font-black text-blue-400 hover:text-blue-300 cursor-pointer underline tracking-wide">คลิกเลือกไฟล์</label>
                    <input id="file-upload" type="file" multiple accept="image/*" className="hidden" onChange={handleFileInput} />
                  </div>
                </div>
              </div>

              {formData.job_type !== "shopee" && (
                <div className="space-y-2 pt-2 border-t border-slate-800 mt-2">
                  <div className="grid grid-cols-5 gap-2">
                    <div className="col-span-3">
                      <label className="block text-[0.75rem] font-black text-slate-400 mb-1 tracking-wide uppercase">
                        ค่าอาหาร (บาท)
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        className="w-full bg-indigo-900 border border-indigo-700 p-2.5 rounded-xl text-lg outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-500 transition-all font-black text-white placeholder-indigo-300 shadow-sm"
                        value={formData.total_price}
                        onChange={(e) => setFormData({ ...formData, total_price: e.target.value.replace(/[^0-9]/g, "") })}
                        placeholder="0"
                      />
                    </div>
                    
                    <div className="col-span-2">
                      <label className="block text-[0.75rem] font-black text-slate-400 mb-1 tracking-wide uppercase">
                        ช่องทางชำระเงิน
                      </label>
                      <select
                        required
                        className="w-full bg-cyan-900 border border-cyan-700 p-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-cyan-600 focus:border-cyan-500 transition-all cursor-pointer font-bold text-white shadow-sm"
                        value={formData.payment_method}
                        onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                      >
                        <option value="" disabled>เลือกช่องทาง...</option>
                        <option value="โอน">📱 โอน</option>
                        <option value="เงินสด">💵 เงินสด</option>
                        <option value="คนละครึ่ง">½ คนละครึ่ง</option>
                      </select>
                    </div>
                  </div>

                  <div className="relative p-3 bg-slate-800/50 border border-slate-700 rounded-2xl shadow-sm">
                    <label className="text-[0.75rem] font-black text-slate-400 mb-1.5 tracking-wide flex items-center uppercase">
                      <Search size={14} className="mr-1.5" /> สถานที่จัดส่ง / ลิงก์แผนที่ *
                    </label>
                    <input
                      type="text"
                      required
                      className="w-full bg-slate-900 border border-slate-600 p-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-slate-500 focus:border-slate-400 font-bold text-white transition-all placeholder-slate-400 shadow-sm"
                      value={formData.location_name}
                      onChange={(e) => handleLocationSearch(e.target.value)}
                      onFocus={() => {
                        if (unifiedResults.length > 0) setShowSuggestions(true);
                      }}
                      onBlur={() =>
                        setTimeout(() => setShowSuggestions(false), 200)
                      }
                      placeholder="พิมพ์ชื่อหอพัก หรือ วางลิงก์ Google Maps ที่ลูกค้าแชร์มา..."
                    />

                    {showSuggestions && unifiedResults.length > 0 && (
                      <ul className="absolute z-50 bg-slate-800 border border-slate-700 rounded-2xl shadow-2xl mt-2 max-h-60 overflow-y-auto divide-y divide-slate-700 thin-scrollbar w-11/12 max-w-full">
                        {unifiedResults.map((item, idx) => (
                          <li
                            key={idx}
                            className="p-4 hover:bg-slate-700 cursor-pointer text-base flex justify-between items-center transition-colors group/item"
                            onClick={() => selectUnifiedResult(item)}
                          >
                            <div className="flex flex-col pr-4">
                              <div className="font-black text-white flex items-center group-hover/item:text-blue-400 transition-colors">
                                {item.type === "store" ? (
                                  <Store size={14} className="mr-2 text-blue-400" />
                                ) : (
                                  <MapIcon size={14} className="mr-2 text-rose-400" />
                                )}
                                {item.name}
                              </div>
                              <div className="text-sm text-slate-400 font-medium truncate mt-1">
                                {item.address}
                              </div>
                            </div>
                            <div className="shrink-0">
                              {item.type === "store" ? (
                                <span className="text-sm font-black bg-blue-900/50 text-blue-300 px-2.5 py-1 rounded-lg border border-blue-800">
                                  หมุดร้าน ({item.distanceText})
                                </span>
                              ) : (
                                <span className="text-sm font-black bg-slate-900 text-slate-300 px-2.5 py-1 rounded-lg border border-slate-700">
                                  Google Maps
                                </span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex justify-end pt-4 pb-4">
                      <Link
                        href="/dorms"
                        target="_blank"
                        className="inline-flex items-center gap-1.5 text-[0.75rem] font-black text-blue-400 hover:text-white hover:bg-blue-600 transition-colors uppercase tracking-widest bg-blue-900/30 border border-blue-800 px-3 py-2 rounded-xl active:scale-95 cursor-pointer shadow-sm"
                      >
                        <Plus size={12} strokeWidth={3} /> ไปหน้าเพิ่มที่อยู่ใหม่หากยังไม่มีข้อมูลในระบบร้าน
                      </Link>
                    </div>

                    <div className="border-t border-slate-700 pt-4">
                      <label className="block text-sm font-black text-slate-400 mb-2 tracking-wide uppercase">
                        รายละเอียดเพิ่มเติม (Note)
                      </label>
                      <textarea
                        rows={2}
                        className="w-full bg-slate-900 border border-slate-700 p-4 rounded-2xl text-base outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all resize-none font-medium leading-relaxed text-white placeholder-slate-500 shadow-sm"
                        value={formData.details}
                        onChange={(e) =>
                          setFormData({ ...formData, details: e.target.value })
                        }
                        placeholder="ระบุข้อความถึงไรเดอร์..."
                      />
                    </div>
                  </div>
                </div>
                
              )}
              {/* 🌟 ปุ่มสร้างออเดอร์ สำหรับมือถือและแท็บเล็ต (จะซ่อนบนจอคอมเพราะมีฝั่งขวาแล้ว) 🌟 */}
              <div className="mt-8 pb-4 block lg:hidden">
                <button
                  type="submit"
                  form="orderForm"
                  disabled={isUploading}
                  className="w-full bg-blue-600 text-white font-black py-4 rounded-2xl hover:bg-blue-500 transition-all duration-300 flex justify-center items-center cursor-pointer text-base uppercase tracking-widest disabled:bg-slate-700 disabled:text-slate-400 active:scale-95 shadow-lg shadow-blue-500/30"
                >
                  {isUploading
                    ? "กำลังจัดเก็บข้อมูล..."
                    : editingId
                      ? "บันทึกการแก้ไข"
                      : "สร้างออเดอร์"}
                </button>
              </div>
            </form>
            </div>

            {/* 🌟 Right Pane: Order Summary */}
            <div className="hidden lg:flex flex-col w-[28%] bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 border border-slate-800 rounded-4xl h-full">
              <div className="p-6 border-b border-slate-800 bg-slate-900/90 backdrop-blur-xl shrink-0">
                <h3 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                  <ClipboardList className="text-rose-500" size={24} />
                  สรุปออเดอร์
                </h3>
                <p className="text-slate-400 text-sm mt-2">ดูยอด รวม และรายการที่เลือกแบบเรียลไทม์</p>
              </div>
              <div className="flex-1 overflow-y-auto thin-scrollbar p-6 space-y-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-slate-400 uppercase tracking-widest text-[0.75rem] font-black">
                    <span>เมนูที่เพิ่ม</span>
                    <span>{orderLineItems.length} รายการ</span>
                  </div>
                  <div className="space-y-2">
                    {orderLineItems.length > 0 ? orderLineItems.map((line, idx) => (
                      <div key={idx} className="rounded-3xl bg-slate-800 border border-slate-700 p-3 text-sm text-slate-200">
                        {line}
                      </div>
                    )) : (
                      <div className="text-slate-500 text-sm font-medium">ยังไม่มีเมนู</div>
                    )}
                  </div>
                </div>

                <div className="p-4 bg-slate-800 border border-slate-700 rounded-3xl">
                  <div className="text-slate-400 uppercase tracking-wide text-[0.75rem] font-black mb-4">สรุปราคา</div>
                  <div className="space-y-3 text-sm text-slate-300">
                    <div className="flex justify-between">
                      <span>ค่าอาหาร</span>
                      <span>฿{Number(formData.total_price || 0).toLocaleString()}</span>
                    </div>
                    
                  </div>
                  <div className="border-t border-slate-700 pt-4 mt-4 flex justify-between items-center text-white font-black text-lg">
                    <span>รวมทั้งหมด</span>
                  </div>
                </div>

                <div className="p-4 bg-slate-800 border border-slate-700 rounded-3xl space-y-3">
                  <div className="text-slate-400 uppercase tracking-wide text-[0.75rem] font-black">รายละเอียดด่วน</div>
                  <div className="text-sm text-slate-200 space-y-2">
                    <div className="flex justify-between"><span>ประเภทงาน</span><span>{formData.job_type}</span></div>
                    <div className="flex justify-between"><span>ช่องทางชำระ</span><span>{formData.payment_method}</span></div>
                    <div className="flex justify-between"><span>ชื่อที่อยู่</span><span>{formData.location_name || '-'}</span></div>
                  </div>
                </div>

                <button
                  type="submit"
                  form="orderForm"
                  disabled={isUploading}
                  className="w-full bg-blue-600 text-white font-black py-4 rounded-4xl hover:bg-blue-500 hover:-translate-y-1 hover:shadow-xl hover:shadow-blue-500/20 transition-all duration-300 flex justify-center items-center cursor-pointer text-base uppercase tracking-widest disabled:bg-slate-700 disabled:text-slate-400 disabled:hover:translate-y-0 disabled:hover:shadow-none active:scale-95 shadow-lg shadow-blue-500/20"
                >
                  {isUploading
                    ? "กำลังจัดเก็บข้อมูล..."
                    : editingId
                      ? "บันทึกการแก้ไข"
                      : "สร้างออเดอร์"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 Status Change Modal */}
      {statusModal.isOpen && statusModal.order && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200 z-150">
          <div className="bg-white rounded-4xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 flex flex-col relative border border-white/20">
            <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-white">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-blue-100 text-blue-500 rounded-full flex items-center justify-center shadow-inner">
                  <ArrowRightLeft size={24} className="animate-wiggle" />
                </div>
                <h3 className="text-2xl font-black text-slate-800 tracking-tight">
                  เปลี่ยนสถานะ
                </h3>
              </div>
              <button
                onClick={() => setStatusModal({ isOpen: false, order: null })}
                className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400 active:scale-90"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 flex flex-col gap-3 bg-slate-50/50">
              {["ออเดอร์ใหม่", "กำลังทำ", "รับงาน", "ส่งแล้ว/เสร็จ"].map((st) => (
                <button
                  key={st}
                  disabled={statusModal.order?.status === st}
                  onClick={() => executeStatusChange(st)}
                  className={`w-full py-4 rounded-2xl text-base font-black transition-all shadow-sm flex items-center justify-center active:scale-95 ${
                    statusModal.order?.status === st
                      ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
                      : st === "ออเดอร์ใหม่"
                        ? "bg-blue-50 hover:bg-blue-500 hover:text-white text-blue-700 border border-blue-200 hover:shadow-lg shadow-blue-500/30"
                        : st === "กำลังทำ"
                          ? "bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-700 border border-amber-200 hover:shadow-lg shadow-amber-500/30"
                          : st === "รับงาน"
                            ? "bg-purple-50 hover:bg-purple-500 hover:text-white text-purple-700 border border-purple-200 hover:shadow-lg shadow-purple-500/30"
                            : "bg-emerald-50 hover:bg-emerald-500 hover:text-white text-emerald-700 border border-emerald-200 hover:shadow-lg shadow-emerald-500/30"
                  }`}
                >
                  {statusModal.order?.status === st
                    ? `📌 สถานะปัจจุบัน: ${st === 'รับงาน' ? 'รับงาน (ทำอาหารเสร็จ)' : st}`
                    : `เปลี่ยนเป็น: ${st === 'รับงาน' ? 'รับงาน (ทำอาหารเสร็จ)' : st}`}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 🌟 View Details Modal */}
      {selectedViewOrder && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 animate-in fade-in duration-200 backdrop-blur-sm z-50">
          <div className="bg-white rounded-4xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 border border-slate-100 flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center p-5 md:p-6 border-b border-slate-100 bg-white sticky top-0 z-10 shrink-0">
              <h3 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight flex items-center">
                <ClipboardList size={20} className="mr-2 text-blue-600" />{" "}
                รายละเอียดออเดอร์
              </h3>
              <button
                type="button"
                onClick={() => setSelectedViewOrder(null)}
                className="text-slate-400 hover:text-red-500 hover:bg-red-50 p-2 rounded-xl transition-all cursor-pointer hover:rotate-90 duration-300 active:scale-90"
              >
                <X size={20} strokeWidth={3} />
              </button>
            </div>

            <div className="p-5 md:p-6 space-y-5 overflow-y-auto bg-slate-50/30 thin-scrollbar">
              <div className="flex justify-between items-end border-b border-slate-100 pb-4">
                <div>
                  <div className="text-sm font-black text-slate-400 mb-1 tracking-wider uppercase">
                    เลขที่ออเดอร์
                  </div>
                  <div className="text-4xl md:text-5xl font-black text-slate-800 tracking-tighter">
                    {selectedViewOrder.order_number}
                  </div>
                </div>
                <div className="text-right mb-1">
                  <button
                    onClick={() => {
                      setStatusModal({
                        isOpen: true,
                        order: selectedViewOrder,
                      });
                    }}
                    className={`flex items-center gap-1.5 text-sm font-black px-3 py-1.5 rounded-lg shadow-sm border cursor-pointer hover:scale-105 active:scale-95 transition-all ${
                      selectedViewOrder.status === "New"
                        ? "bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-200"
                        : selectedViewOrder.status === "กำลังทำ"
                          ? "bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200"
                          : selectedViewOrder.status === "รับงาน"
                            ? "bg-indigo-100 text-indigo-800 border-indigo-300 hover:bg-indigo-200"
                            : "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200"
                    }`}
                    title="คลิกเพื่อแก้ไขสถานะ"
                  >
                    {selectedViewOrder.status === 'รับงาน' ? 'รับงาน (ทำเสร็จแล้ว)' : selectedViewOrder.status}{" "}
                    <ArrowRightLeft size={12} className="opacity-70" />
                  </button>
                </div>
              </div>

              {(currentUserRole === "admin" || currentUserRole === "superadmin") &&
                (selectedViewOrder as Order & { contact_source?: string })
                  .contact_source && (
                  <div className="space-y-2 mt-2 mb-4">
                    <div className="text-[0.75rem] font-black text-slate-500 uppercase tracking-wider flex items-center">
                      <Store size={14} className="mr-1.5 text-blue-500" /> แหล่งที่มา / ร้าน
                    </div>
                    <div className="p-3 bg-slate-100 rounded-xl border border-slate-200 text-base font-black text-slate-800 shadow-sm flex items-center">
                      {
                        (
                          selectedViewOrder as Order & {
                            contact_source?: string;
                          }
                        ).contact_source
                      }
                    </div>
                  </div>
                )}

              {(currentUserRole === 'admin' || currentUserRole === 'superadmin') && (selectedViewOrder as Order & { contact_link?: string }).contact_link && (
                <div className="space-y-2">
                  <div className="text-sm font-black text-indigo-500 uppercase tracking-wider flex items-center">
                    <Lock size={14} className="mr-1.5" /> ช่องทางติดต่อลูกค้า (ลับ)
                  </div>
                  
                  {(() => {
                    const isRevealed = currentUserRole === 'superadmin' || isEmergencyMode || showContactInfo;
                    return (
                      <div className={`p-3 rounded-xl border flex justify-between items-center shadow-inner ${isEmergencyMode ? "bg-rose-50 border-rose-200" : "bg-indigo-50 border-indigo-100"}`}>
                        {isRevealed ? (
                          <a 
                            href={(selectedViewOrder as Order & { contact_link?: string }).contact_link!.startsWith('http') ? (selectedViewOrder as Order & { contact_link?: string }).contact_link : `https://${(selectedViewOrder as Order & { contact_link?: string }).contact_link}`} 
                            target="_blank" 
                            rel="noreferrer"
                            className="text-blue-600 font-bold text-sm underline break-all"
                          >
                            {(selectedViewOrder as Order & { contact_link?: string }).contact_link}
                          </a>
                        ) : (
                          <div className="text-sm text-indigo-300 blur-sm select-none font-black tracking-widest">
                            https://facebook.com/hidden-data...
                          </div>
                        )}
                        
                        {!isRevealed && (
                          <button
                            onClick={() => {
                              const pin = window.prompt("กรุณาใส่รหัส PIN เพื่อดูข้อมูลลูกค้า (ค่าเริ่มต้น: 9999):");
                              if (pin === "9999") setShowContactInfo(true);
                              else if (pin) alert("รหัสผ่านไม่ถูกต้อง ❌");
                            }}
                            className="ml-3 px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg text-[0.75rem] font-black transition-colors shrink-0 shadow-sm cursor-pointer"
                          >
                            ปลดล็อก
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {selectedViewOrder.menu && (
                <div className="space-y-2">
                  <div className="text-sm font-black text-slate-400 uppercase tracking-wider">
                    รายการที่สั่ง
                  </div>
                  <div className="p-4 bg-blue-50/50 rounded-2xl border border-blue-100/50 text-base text-slate-700 font-bold whitespace-pre-line leading-relaxed shadow-inner">
                    {selectedViewOrder.menu}
                  </div>
                </div>
              )}

              {selectedViewOrder.details && (
                <div className="space-y-2">
                  <div className="text-sm font-black text-slate-400 uppercase tracking-wider">
                    หมายเหตุ (Note)
                  </div>
                  <div className="p-4 bg-yellow-50/50 rounded-2xl border border-yellow-100/50 text-sm md:text-base text-slate-600 font-medium whitespace-pre-line leading-relaxed">
                    {selectedViewOrder.details}
                  </div>
                </div>
              )}

              {selectedViewOrder.image_url && (
                <div className="space-y-2">
                  <div className="text-sm font-black text-slate-400 uppercase tracking-wider flex items-center">
                    <ImageIcon size={14} className="mr-1.5" /> รูปภาพแนบ
                  </div>
                  <div className="flex flex-col gap-3">
                    {selectedViewOrder.image_url
                      .split(",")
                      .filter(Boolean)
                      .map((imgUrl: string, i: number) => (
                        <div
                          key={i}
                          onClick={() =>
                            setImageGallery({
                              urls: selectedViewOrder
                                .image_url!.split(",")
                                .filter(Boolean),
                              startIndex: i,
                            })
                          }
                          className="relative w-full h-48 rounded-2xl overflow-hidden shadow-sm border border-slate-200 hover:shadow-md transition-shadow cursor-zoom-in bg-black/10"
                        >
                          <Image
                            src={mediaUrl(imgUrl)}
                            fill
                            sizes="(max-width: 768px) 100vw, 33vw"
                            className="object-contain"
                            alt={`img-${i}`}
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-100 p-4 space-y-3 text-base shadow-sm">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">ประเภทงาน:</span>
                  <span className="font-black text-slate-700 uppercase px-2.5 py-1 bg-slate-50 rounded-md border border-slate-200">
                    {selectedViewOrder.job_type}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-slate-100">
                  <span className="text-slate-500 font-medium">
                    ยอดเรียกเก็บ:
                  </span>
                  <span className="font-black text-blue-600 text-2xl">
                    ฿{selectedViewOrder.total_price || 0}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-slate-100">
                  <span className="text-slate-500 font-medium">ค่าส่ง:</span>
                  <span className="font-black text-orange-500 text-2xl">
                    ฿{selectedViewOrder.delivery_fee || 0}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">
                    การชำระเงิน:
                  </span>
                  <span
                    className={`font-black text-sm uppercase px-2.5 py-1 rounded-md ${selectedViewOrder.payment_method === "โอน" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}`}
                  >
                    {selectedViewOrder.payment_method || "เงินสด"}
                  </span>
                </div>
              </div>

              {selectedViewOrder.address && (
                <div className="space-y-2">
                  <div className="text-sm font-black text-slate-400 uppercase tracking-wider">
                    สถานที่จัดส่ง
                  </div>
                  <div className="flex items-start text-sm md:text-base text-slate-700 bg-red-50/50 p-4 rounded-2xl border border-red-100 font-bold">
                    <MapIcon
                      size={16}
                      className="mr-2 mt-0.5 text-red-500 shrink-0"
                    />
                    <span className="leading-relaxed break-all">
                      {selectedViewOrder.address.startsWith("http") ? (
                        <a
                          href={selectedViewOrder.address}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 underline cursor-pointer"
                        >
                          {selectedViewOrder.address}
                        </a>
                      ) : (
                        selectedViewOrder.address
                      )}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 md:p-5 shrink-0 bg-white border-t border-slate-100 mt-0 flex flex-col gap-2 shadow-2xl z-20">
              {selectedViewOrder.status === "ออเดอร์ใหม่" &&
                selectedViewOrder.job_type !== "shopee" && (
                  <button
                    onClick={() => handleStartOrder(selectedViewOrder.id)}
                    className="w-full py-3.5 md:py-4 bg-blue-600 text-white font-black rounded-4xl hover:bg-blue-700 transition-all cursor-pointer shadow-lg active:scale-95 text-sm md:text-base uppercase tracking-wide flex items-center justify-center gap-2"
                  >
                    <PlayCircle size={18} /> ยืนยัน: ครัวเริ่มทำอาหาร
                  </button>
                )}
              {selectedViewOrder.status === "กำลังทำ" &&
                selectedViewOrder.job_type !== "shopee" && (
                  <button
                    onClick={() => handleFinishOrder(selectedViewOrder.id)}
                    className={`w-full py-3.5 md:py-4 text-white font-black rounded-4xl transition-all cursor-pointer shadow-lg active:scale-95 text-sm md:text-base uppercase tracking-wide flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600`}
                  >
                    <ChefHat size={18} /> ยืนยัน: ครัวทำเสร็จแล้ว
                  </button>
                )}
              <button
                onClick={() => setSelectedViewOrder(null)}
                className="w-full py-3 md:py-3.5 bg-slate-100 text-slate-600 font-bold rounded-4xl hover:bg-slate-200 transition-all cursor-pointer active:scale-95 text-sm uppercase tracking-widest"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 Image Gallery (ปรับพื้นหลังโปร่งใส) */}
      {imageGallery && (
        <div
          className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm flex flex-col animate-in fade-in duration-200 z-200"
          onClick={() => {
            setImageGallery(null);
            setImgScale(1);
          }}
        >
          <div className="absolute top-0 left-0 right-0 p-5 flex justify-between items-center z-210 text-white pointer-events-none">
            <span className="font-bold text-xs bg-white/20 backdrop-blur-md px-3 py-1.5 rounded-full shadow-sm">
              คลิก 2 ครั้งเพื่อซูม / ใช้ปุ่มลูกศรเลื่อน
            </span>
            <button
              type="button"
              onClick={() => {
                setImageGallery(null);
                setImgScale(1);
              }}
              className="p-2.5 bg-white/10 hover:bg-white/20 rounded-full transition-colors active:scale-90 pointer-events-auto cursor-pointer"
            >
              <X size={20} strokeWidth={2.5} />
            </button>
          </div>
          {imageGallery.urls.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  scrollGallery("left");
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 rounded-full text-white z-210 transition-all cursor-pointer hidden md:block"
              >
                <ChevronLeft size={24} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  scrollGallery("right");
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 rounded-full text-white z-210 transition-all cursor-pointer hidden md:block"
              >
                <ChevronRight size={24} />
              </button>
            </>
          )}
          <div
            ref={galleryRef}
            className="flex-1 w-full flex overflow-x-auto snap-x snap-mandatory thin-scrollbar z-200"
          >
            {imageGallery.urls.map((url, i) => (
              <div
                key={i}
                className={`w-full h-full shrink-0 snap-center p-2 flex overflow-auto ${imgScale > 1 ? "items-start justify-start" : "items-center justify-center"}`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={mediaUrl(url)}
                  className={`transition-all duration-300 origin-center cursor-zoom-in shadow-2xl rounded-lg ${imgScale > 1 ? "m-auto" : ""}`}
                  style={{
                    width: imgScale > 1 ? `${imgScale * 100}%` : "100%",
                    height: imgScale > 1 ? "auto" : "100%",
                    objectFit: "contain",
                    maxWidth: imgScale > 1 ? "none" : "100%",
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setImgScale((prev) => (prev === 1 ? 2.5 : 1));
                  }}
                  alt={`Gallery ${i}`}
                />
              </div>
            ))}
          </div>
          <div
            className="absolute bottom-10 left-1/2 transform -translate-x-1/2 flex items-center gap-6 bg-gray-800/80 px-6 py-3 rounded-full backdrop-blur-md shadow-2xl z-210"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setImgScale((prev) => Math.max(1, prev - 0.5))}
              className={`p-2 rounded-full transition-all cursor-pointer ${imgScale <= 1 ? "text-slate-500 cursor-not-allowed" : "text-white hover:bg-white/20"}`}
              disabled={imgScale <= 1}
            >
              <ZoomOut size={24} />
            </button>
            <span className="text-white font-black text-sm w-12 text-center">
              {Math.round(imgScale * 100)}%
            </span>
            <button
              onClick={() => setImgScale((prev) => Math.min(4, prev + 0.25))}
              className={`p-2 rounded-full transition-all cursor-pointer ${imgScale >= 4 ? "text-slate-500 cursor-not-allowed" : "text-white hover:bg-white/20"}`}
              disabled={imgScale >= 4}
            >
              <ZoomIn size={24} />
            </button>
          </div>
        </div>
      )}

      {/* ป้ายสถานะ: แดง = การเชื่อมต่อขาด, ส้ม = เสียงยังถูกล็อก (ต้องแตะจอ), ฟ้า = พร้อม */}
      <div className={`fixed ${showDraftTray ? "bottom-28" : "bottom-6"} right-6 z-40 ${realtimeOk && audioReady ? "pointer-events-none" : ""}`}>
        {!realtimeOk ? (
          <button
            onClick={() => window.location.reload()}
            className="bg-rose-600 text-white p-2.5 rounded-full shadow-xl shadow-rose-500/40 flex items-center gap-3 cursor-pointer active:scale-95 transition-all"
          >
            <div className="bg-white/20 p-2.5 rounded-full" style={{ animation: "pulse 1s ease-in-out infinite" }}>
              <RefreshCw size={18} className="animate-spin" />
            </div>
            <span className="text-xs font-black pr-3 tracking-widest">
              การเชื่อมต่อขาด กำลังต่อใหม่… (แตะเพื่อรีเฟรช)
            </span>
          </button>
        ) : !audioReady ? (
          <button
            className="bg-amber-500 text-white p-2.5 rounded-full shadow-xl shadow-amber-500/40 flex items-center gap-3 cursor-pointer active:scale-95 transition-all"
          >
            <div className="bg-white/20 p-2.5 rounded-full" style={{ animation: "pulse 1s ease-in-out infinite" }}>
              <Volume2 size={18} />
            </div>
            <span className="text-xs font-black pr-3 tracking-widest">
              แตะหน้าจอเพื่อเปิดเสียงแจ้งเตือน
            </span>
          </button>
        ) : (
          <div className="bg-white/90 backdrop-blur-xl p-2.5 rounded-full shadow-xl border border-slate-100 flex items-center gap-3 animate-in fade-in slide-in-from-bottom-5 duration-500">
            <div
              className="bg-blue-600 p-2.5 rounded-full text-white shadow-lg shadow-blue-500/40"
              style={{ animation: "pulse 2s ease-in-out infinite" }}
            >
              <Volume2 size={18} />
            </div>
            <span className="text-xs font-black text-slate-500 pr-3 tracking-widest uppercase">
              เสียงแจ้งเตือนเปิดแล้ว
            </span>
          </div>
        )}
      </div>

      <style jsx global>{`
        .thin-scrollbar::-webkit-scrollbar {
          height: 6px;
          width: 6px;
        }
        .thin-scrollbar::-webkit-scrollbar-track {
          background: rgba(0, 0, 0, 0.05);
          border-radius: 10px;
        }
        .thin-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.4);
          border-radius: 10px;
        }
        .thin-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.8);
        }

        @keyframes shake {
          0%,
          100% {
            transform: translateX(0);
          }
          25% {
            transform: translateX(-2px) rotate(-1deg);
          }
          50% {
            transform: translateX(2px) rotate(1deg);
          }
          75% {
            transform: translateX(-2px) rotate(-1deg);
          }
        }
        @keyframes wiggle {
          0%,
          100% {
            transform: rotate(-3deg);
          }
          50% {
            transform: rotate(3deg);
          }
        }
        @keyframes float {
          0%,
          100% {
            transform: translateY(0);
          }
          50% {
            transform: translateY(-5px);
          }
        }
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
        .animate-float {
          animation: float 3s ease-in-out infinite;
        }
        .animate-wiggle {
          animation: wiggle 2s ease-in-out infinite;
        }
      `}</style>

      

      {isGalleryOpen && (
        <SharedGallery
          branchId={currentBranchId}
          userName={adminName}
          userRole={currentUserRole}
          onClose={() => setIsGalleryOpen(false)}
        />
      )}

      {/* Rider Selection Modal */}
      {riderModalOrder && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-300 z-200">
          <div className="bg-white rounded-4xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 flex flex-col max-h-[80vh]">
            <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-white sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-indigo-100 text-indigo-500 rounded-full flex items-center justify-center shadow-inner">
                  <Users size={24} />
                </div>
                <div>
                  <h3 className="text-2xl font-black text-slate-800 tracking-tight">
                    {riderModalOrder.rider_id ? 'เปลี่ยนคนขับ' : 'มอบหมายงาน'}
                  </h3>
                  <p className="text-slate-500 font-bold text-sm">สำหรับออเดอร์ #{riderModalOrder.order_number}</p>
                </div>
              </div>
              <button
                onClick={() => setRiderModalOrder(null)}
                className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400 active:scale-90"
              >
                <X size={20} />
              </button>
            </div>
            
            <div className="p-4 border-b border-slate-100">
              <div className="relative">
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="ค้นหาชื่อไรเดอร์..."
                  value={riderModalSearch}
                  onChange={(e) => setRiderModalSearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 pl-11 pr-4 text-base font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto thin-scrollbar bg-slate-50/50">
              {isRiderModalLoading ? (
                <div className="flex items-center justify-center p-10 text-slate-500 font-bold">
                  <Loader2 size={24} className="animate-spin mr-2" /> กำลังโหลด...
                </div>
              ) : (
                <div className="p-4 flex flex-col gap-2">
                  {availableRiders
                    .filter(r => r.username.toLowerCase().includes(riderModalSearch.toLowerCase()))
                    .map(rider => (
                      <button
                        key={rider.id}
                        onClick={() => handleSelectRider(rider)}
                        className="w-full text-left p-4 bg-white hover:bg-indigo-50 border border-slate-100 hover:border-indigo-200 rounded-2xl flex items-center gap-4 transition-all duration-200 active:scale-95 shadow-sm group"
                      >
                        <div className="w-10 h-10 bg-slate-100 group-hover:bg-indigo-100 rounded-full flex items-center justify-center font-black text-indigo-800 text-lg transition-colors">
                          {rider.username.charAt(0).toUpperCase()}
                        </div>
                        <span className="font-bold text-lg text-slate-700 group-hover:text-indigo-800 transition-colors">{rider.username}</span>
                      </button>
                    ))
                  }
                  {availableRiders.filter(r => r.username.toLowerCase().includes(riderModalSearch.toLowerCase())).length === 0 && (
                      <div className="text-center p-10 text-slate-500 font-bold">
                        <p>ไม่พบไรเดอร์ที่คุณค้นหา</p>
                      </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 🌟 ดึง Camera Modal แบบแยกไฟล์มาใช้งาน */}
      <AttendanceCameraModal 
        isOpen={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        action={cameraAction}
        userId={currentUser.id}
        userRole={currentUserRole}
        activeAttendance={activeAttendance}
        onSuccess={(newData) => setActiveAttendance(newData)}
      />

    </div>
  );
}
