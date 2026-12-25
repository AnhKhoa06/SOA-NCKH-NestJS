import { UserRound, ChevronLeft, ChevronDown, X } from "lucide-react";
import logoImg from "./assets/logo.png";
import { useState, useEffect } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Navigate,
} from "react-router-dom";
import Login from "./pages/Login";
import "./App.css";
import { ToastProvider } from "./components/Toast";
import Topbar from "./components/Topbar";
import { api, auth, logout } from "./api";
import { HOME, MENU_BY_ROLE, ROLES, ROLE_LABEL } from "./config/menu";
import { ROUTES } from "./config/routes";

// Phiên cũ (trước khi có phân quyền) lưu role "admin": coi như chưa đăng nhập
function readSession() {
  const user = auth.getUser();
  const ok = !!auth.getRefresh() && !!user && ROLES.includes(user.role);
  if (!ok && auth.getRefresh()) auth.clear();
  return ok ? user : null;
}

function App() {
  const [user, setUser] = useState(readSession);
  const [displayName, setDisplayName] = useState("");
  const isLoggedIn = !!user;
  const role = user?.role;

  useEffect(() => {
    if (!user) {
      setDisplayName("");
      return;
    }
    let cancelled = false;
    const ma = (user.maDinhDanh || "").trim();

    if (user.role === "SV" && ma) {
      api
        .get(`/sinh-vien/${encodeURIComponent(ma)}`)
        .then((res) => {
          if (!cancelled) setDisplayName(res?.hoTen || res?.HoTen || "");
        })
        .catch(() => {
          if (!cancelled) setDisplayName("");
        });
    } else if (user.role === "GV" && ma) {
      api
        .get(`/giang-vien/${encodeURIComponent(ma)}`)
        .then((res) => {
          if (!cancelled) setDisplayName(res?.hoTen || res?.HoTen || "");
        })
        .catch(() => {
          if (!cancelled) setDisplayName("");
        });
    } else {
      setDisplayName("");
    }

    return () => {
      cancelled = true;
    };
  }, [user]);

  const profileTitle =
    displayName ||
    (role === "QTV" ? "Quản trị hệ thống" : user?.username || ROLE_LABEL[role]);
  const profileSubtitle =
    role === "SV"
      ? `${ROLE_LABEL.SV} - ${user?.maDinhDanh || user?.username || ""}`
      : role === "GV"
        ? `${ROLE_LABEL.GV} - ${user?.maDinhDanh || user?.username || ""}`
        : `${ROLE_LABEL.QTV} - ${user?.username || "admin"}`;

  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("sidebar-collapsed") === "true",
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [closedGroups, setClosedGroups] = useState({});
  const toggleGroup = (key) =>
    setClosedGroups((g) => ({ ...g, [key]: !g[key] }));

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 900) setMobileOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onEsc);
    };
  }, []);

  // api.js phát sự kiện này khi phiên hết hạn hẳn
  useEffect(() => {
    const onForceLogout = () => setUser(null);
    window.addEventListener("auth:logout", onForceLogout);
    return () => window.removeEventListener("auth:logout", onForceLogout);
  }, []);

  useEffect(() => {
    localStorage.setItem("sidebar-collapsed", collapsed);
  }, [collapsed]);

  // Phím tắt Ctrl + B
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setCollapsed((c) => !c);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    setUser(null);
  };

  const menu = MENU_BY_ROLE[role] || [];

  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              isLoggedIn ? (
                <Navigate to={HOME} />
              ) : (
                <Login onLogin={() => setUser(readSession())} />
              )
            }
          />
          <Route
            path="/*"
            element={
              isLoggedIn ? (
                <div className="layout">
                  {mobileOpen && (
                    <div
                      className="sidebar-backdrop"
                      onClick={() => setMobileOpen(false)}
                      aria-hidden="true"
                    />
                  )}
                  <aside
                    className={`sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}
                  >
                    <button
                      type="button"
                      className="sidebar-mobile-close"
                      onClick={() => setMobileOpen(false)}
                      aria-label="Đóng menu"
                    >
                      <X size={20} />
                    </button>
                    <button
                      className="sidebar-toggle"
                      onClick={() => setCollapsed((c) => !c)}
                      aria-label={collapsed ? "Mở rộng menu" : "Thu gọn menu"}
                      title={
                        collapsed ? "Mở rộng (Ctrl+B)" : "Thu gọn (Ctrl+B)"
                      }
                    >
                      <ChevronLeft size={16} />
                    </button>

                    <div className="sidebar-logo">
                      <img src={logoImg} alt="Logo Trường Đại học Quy Nhơn" />
                    </div>

                    <div className="sidebar-profile">
                      <div className="profile-panel">
                        <div className="avatar">
                          <UserRound size={24} />
                        </div>
                        <div className="profile-info">
                          <div className="profile-name" title={profileTitle}>
                            {profileTitle}
                          </div>
                          <div className="profile-role" title={profileSubtitle}>
                            {profileSubtitle}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="sidebar-scroll">
                      {menu.map((group) => {
                        const isOpen = !closedGroups[group.key];
                        return (
                          <div className="nav-group" key={group.key}>
                            <button
                              className="nav-group-header"
                              onClick={() => toggleGroup(group.key)}
                            >
                              <span className="nav-group-title">
                                {group.title}
                              </span>
                              <ChevronDown
                                size={16}
                                className={isOpen ? "" : "rotated"}
                              />
                            </button>

                            <div
                              className={`nav-group-body ${isOpen ? "open" : ""}`}
                            >
                              <div className="nav-group-inner">
                                {group.items.map(
                                  ({ to, label, icon: Icon }) => (
                                    <NavLink
                                      key={to}
                                      to={to}
                                      className="nav-link"
                                      data-tooltip={label}
                                      onClick={() => setMobileOpen(false)}
                                    >
                                      <Icon size={20} />
                                      <span className="nav-text">{label}</span>
                                    </NavLink>
                                  ),
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </aside>

                  <div className="main-area">
                    <Topbar
                      user={user}
                      displayName={displayName}
                      onLogout={handleLogout}
                      onOpenMobileMenu={() => setMobileOpen(true)}
                    />
                    <main className="content">
                      <Routes>
                        {ROUTES.map((r) => (
                          <Route
                            key={r.path}
                            path={r.path}
                            element={
                              user?.batBuocDoiMatKhau &&
                              r.path !== "/doi-mat-khau" ? (
                                <Navigate to="/doi-mat-khau" replace />
                              ) : r.roles.includes(role) ? (
                                r.element
                              ) : (
                                <Navigate to={HOME} replace />
                              )
                            }
                          />
                        ))}
                        <Route
                          path="*"
                          element={
                            <Navigate
                              to={
                                user?.batBuocDoiMatKhau
                                  ? "/doi-mat-khau"
                                  : HOME
                              }
                              replace
                            />
                          }
                        />
                      </Routes>
                    </main>
                  </div>
                </div>
              ) : (
                <Navigate to="/login" />
              )
            }
          />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}

export default App;
