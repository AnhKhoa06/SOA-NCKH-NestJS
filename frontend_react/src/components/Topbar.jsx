import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, ChevronDown, KeyRound, LogOut, Menu, UserRound } from "lucide-react";
import { api } from "../api";
import { ROLE_LABEL } from "../config/menu";
import "./Topbar.css";

function Topbar({ user, displayName, onLogout, onOpenMobileMenu }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [hasNewNotif, setHasNewNotif] = useState(false);
  const latestIdRef = useRef(0);
  const boxRef = useRef(null);

  const seenKey = `notif-seen-${user?.username || "user"}`;

  const markBellSeen = useCallback(() => {
    if (latestIdRef.current > 0) {
      localStorage.setItem(seenKey, String(latestIdRef.current));
    }
    setHasNewNotif(false);
  }, [seenKey]);

  const checkUnread = useCallback(async () => {
    if (!user?.username) return;
    try {
      const res = await api.get("/thong-bao?chuaDoc=true&page=1&size=1");
      const total = Number(res?.total || 0);
      const topId = Number(res?.data?.[0]?.idThongBao || 0);
      if (topId > 0) latestIdRef.current = topId;

      if (pathname === "/thong-bao") {
        if (topId > 0) localStorage.setItem(seenKey, String(topId));
        setHasNewNotif(false);
        return;
      }

      const lastSeen = Number(localStorage.getItem(seenKey) || 0);
      setHasNewNotif(total > 0 && topId > lastSeen);
    } catch {
      // Bỏ qua lỗi mạng nền khi kiểm tra thông báo
    }
  }, [pathname, seenKey, user?.username]);

  useEffect(() => {
    const onClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    setOpen(false);
    if (pathname === "/thong-bao") {
      markBellSeen();
    }
    void checkUnread();
  }, [pathname, checkUnread, markBellSeen]);

  useEffect(() => {
    const onRefresh = () => void checkUnread();
    const timer = setInterval(onRefresh, 20000);
    window.addEventListener("focus", onRefresh);
    window.addEventListener("thong-bao:updated", onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("thong-bao:updated", onRefresh);
    };
  }, [checkUnread]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="topbar-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Mở menu điều hướng"
        >
          <Menu size={22} />
        </button>
        <h1 className="topbar-title">TRƯỜNG ĐẠI HỌC QUY NHƠN</h1>
      </div>

      <div className="topbar-right">
        <Link
          to="/thong-bao"
          className="topbar-bell"
          title={hasNewNotif ? "Có thông báo mới" : "Thông báo"}
          onClick={markBellSeen}
        >
          <Bell size={20} />
          {hasNewNotif && <span className="topbar-dot" aria-label="Có thông báo mới" />}
        </Link>

        <div className="topbar-user" ref={boxRef}>
          <button
            className="topbar-user-btn"
            onClick={() => setOpen((o) => !o)}
          >
            <span className="topbar-avatar">
              <UserRound size={18} />
            </span>
            <span className="topbar-user-text">
              <span className="topbar-user-name">
                {displayName || user.username}
              </span>
              <span className="topbar-user-role">{ROLE_LABEL[user.role]}</span>
            </span>
            <ChevronDown size={16} />
          </button>

          {open && (
            <div className="topbar-menu">
              <Link to="/ho-so-ca-nhan">
                <UserRound size={16} /> Hồ sơ cá nhân
              </Link>
              <Link to="/doi-mat-khau">
                <KeyRound size={16} /> Đổi mật khẩu
              </Link>
              <button onClick={onLogout}>
                <LogOut size={16} /> Đăng xuất
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Topbar;
