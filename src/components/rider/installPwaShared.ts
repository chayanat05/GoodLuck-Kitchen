// ใช้ร่วม server (root layout) + client (InstallPwaPrompt.tsx)
// Chrome/Android ส่ง event "beforeinstallprompt" ครั้งเดียวตอนโหลดหน้า อาจมาก่อน React พร้อม
// → ดักไว้ตั้งแต่ต้นแล้วเก็บไว้ที่ window.__glInstallEvent ให้ป๊อปอัพเอาไปใช้ทีหลัง
// (เฉพาะหน้า /rider — หน้าอื่นปล่อยให้เบราว์เซอร์ทำตามปกติ)
export const INSTALL_CAPTURE_SCRIPT = `(function(){try{if(location.pathname.indexOf('/rider')!==0)return;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__glInstallEvent=e;window.dispatchEvent(new Event('gl-install-ready'));});}catch(e){}})();`;
