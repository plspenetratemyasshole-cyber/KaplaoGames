"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Menu, Button, Switch } from "antd";
import {
  MenuOutlined,
  CloseOutlined,
  HomeOutlined,
  UserOutlined,
  LoginOutlined,
  LogoutOutlined,
  BulbOutlined,
  ShopOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import styles from "./MobileNav.module.css";

type MobileNavProps = {
  isSignedIn: boolean;
  nickname?: string;
  isSuperAdmin?: boolean;
  balance?: number | null;
  onSignOut?: () => void;
};

export default function MobileNav({
  isSignedIn,
  nickname,
  isSuperAdmin,
  balance,
  onSignOut,
}: MobileNavProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [fetchedBalance, setFetchedBalance] = useState<number | null>(null);

  const loadBalance = useCallback(async () => {
    if (typeof window === "undefined") return;
    const token =
      localStorage.getItem("kaplao.account.token") ||
      localStorage.getItem("kaplao.admin.token") ||
      "";
    if (!token) {
      setFetchedBalance(null);
      return;
    }

    try {
      const res = await fetch("/api/economy/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data && typeof data.balance === "number") {
        setFetchedBalance(data.balance);
      }
    } catch {
      // Ignore transient nav fetch errors
    }
  }, []);

  useEffect(() => {
    const savedTheme = localStorage.getItem("kaplao.theme");
    const prefersDark =
      savedTheme === "dark" ||
      (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setIsDark(prefersDark);
  }, []);

  useEffect(() => {
    if (typeof balance === "number") {
      setFetchedBalance(balance);
      return;
    }
    if (isSignedIn) {
      void loadBalance();
    } else {
      setFetchedBalance(null);
    }
  }, [balance, isSignedIn, loadBalance]);

  useEffect(() => {
    const onBalanceEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ balance?: number }>).detail;
      if (detail && typeof detail.balance === "number") {
        setFetchedBalance(detail.balance);
      } else {
        void loadBalance();
      }
    };
    window.addEventListener("kaplao:economy-updated", onBalanceEvent);
    return () => {
      window.removeEventListener("kaplao:economy-updated", onBalanceEvent);
    };
  }, [loadBalance]);

  const toggleMenu = () => {
    setIsMenuOpen((prev) => !prev);
  };

  const closeMenu = () => {
    setIsMenuOpen(false);
  };

  const toggleTheme = (checked: boolean) => {
    const newTheme = checked ? "dark" : "light";
    localStorage.setItem("kaplao.theme", newTheme);
    document.documentElement.setAttribute("data-theme", newTheme);
    if (checked) {
      document.documentElement.classList.add("dark-theme");
    } else {
      document.documentElement.classList.remove("dark-theme");
    }
    setIsDark(checked);
    window.dispatchEvent(new CustomEvent("themeChange", { detail: { isDark: checked } }));
  };

  const displayBalance = typeof balance === "number" ? balance : fetchedBalance;

  return (
    <>
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <Link href="/" className={styles.logo}>
            <span className={styles.logoText}>Kaplao</span>
          </Link>
          <div className={styles.headerRight}>
            <Link href="/market" className={styles.balanceBadge} title="Открыть Маркетплейс">
              <span>⚖️</span>
              <span>Маркетплейс</span>
            </Link>
            {isSignedIn && displayBalance !== null && displayBalance !== undefined ? (
              <Link href="/shop" className={styles.balanceBadge} title="Открыть Магазин KapCoins">
                <span>🪙</span>
                <span>{displayBalance.toLocaleString("ru-RU")} KC</span>
              </Link>
            ) : (
              <Link href="/shop" className={styles.balanceBadge} title="Открыть Магазин KapCoins">
                <span>🛒</span>
                <span>Магазин</span>
              </Link>
            )}
            <Button
              type="text"
              size="large"
              onClick={toggleMenu}
              icon={isMenuOpen ? <CloseOutlined /> : <MenuOutlined />}
              className={styles.menuButton}
            />
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <div className={styles.menu}>
          <Menu
            mode="vertical"
            className={styles.menuList}
            items={[
              {
                key: "home",
                icon: <HomeOutlined />,
                label: <Link href="/">Home</Link>,
                onClick: closeMenu,
              },
              {
                key: "shop",
                icon: <ShopOutlined />,
                label: (
                  <Link href="/shop">
                    Магазин{isSignedIn && displayBalance !== null && displayBalance !== undefined ? ` (${displayBalance.toLocaleString("ru-RU")} KC)` : ""}
                  </Link>
                ),
                onClick: closeMenu,
              },
              {
                key: "market",
                icon: <SwapOutlined />,
                label: <Link href="/market">Маркетплейс</Link>,
                onClick: closeMenu,
              },
              ...(isSignedIn
                ? [
                    {
                      key: "account-section",
                      label: `${nickname}'s Account`,
                      type: "group" as const,
                    },
                    {
                      key: "account",
                      icon: <UserOutlined />,
                      label: <Link href="/account">Profile</Link>,
                      onClick: closeMenu,
                    },
                    {
                      key: "change-nickname",
                      label: <Link href="/account/change-nickname">Change Nickname</Link>,
                      onClick: closeMenu,
                    },
                    {
                      key: "change-password",
                      label: <Link href="/account/change-password">Change Password</Link>,
                      onClick: closeMenu,
                    },
                    {
                      key: "contact-dev",
                      label: <Link href="/account/contact-dev">Contact Developer</Link>,
                      onClick: closeMenu,
                    },
                    {
                      key: "delete-divider",
                      type: "divider" as const,
                    },
                    {
                      key: "delete-account",
                      danger: true,
                      label: <Link href="/account">Delete Account</Link>,
                      onClick: closeMenu,
                    },
                    ...(isSuperAdmin
                      ? [
                          {
                            key: "admin-divider",
                            type: "divider" as const,
                          },
                          {
                            key: "admin",
                            label: <Link href="/admin">🔑 Admin Panel</Link>,
                            onClick: closeMenu,
                          },
                        ]
                      : []),
                    {
                      key: "logout",
                      icon: <LogoutOutlined />,
                      label: "Sign Out",
                      onClick: () => {
                        closeMenu();
                        onSignOut?.();
                      },
                    },
                  ]
                : [
                    {
                      key: "auth-section",
                      label: "Account",
                      type: "group" as const,
                    },
                    {
                      key: "login",
                      icon: <LoginOutlined />,
                      label: <Link href="/login">Log In</Link>,
                      onClick: closeMenu,
                    },
                    {
                      key: "register",
                      label: <Link href="/register">Register</Link>,
                      onClick: closeMenu,
                    },
                  ]),
              {
                key: "theme-divider",
                type: "divider" as const,
              },
              {
                key: "theme",
                icon: <BulbOutlined />,
                label: (
                  <div className={styles.themeToggle}>
                    <span className={styles.themeLabel}>
                      {isDark ? "Dark Theme" : "Light Theme"}
                    </span>
                    <Switch checked={isDark} onChange={toggleTheme} />
                  </div>
                ),
                onClick: () => toggleTheme(!isDark),
              },
            ]}
          />
        </div>
      )}
    </>
  );
}
