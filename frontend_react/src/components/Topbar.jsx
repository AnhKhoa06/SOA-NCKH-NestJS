import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, ChevronDown, KeyRound, LogOut, Menu, UserRound } from "lucide-react";
import { ROLE_LABEL } from "../config/menu";
import "./Topbar.css";

// unread: số thông báo chưa đọc. Lịch (Notification) sẽ nối vào đây sau.
function Topbar({ user, displayName, onLogout, onOpenMobileMenu, unread = 0 }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    const onClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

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
        <Link to="/thong-bao" className="topbar-bell" title="Thông báo">
          <Bell size={20} />
          {unread > 0 && (
            <span className="topbar-badge">{unread > 99 ? "99+" : unread}</span>
          )}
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
