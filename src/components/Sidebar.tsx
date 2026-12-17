import type { ReactNode } from "react";
import type { Tab, Theme } from "../types";
import { InfoIcon, LogoIcon, MistakeBookIcon, MoonIcon, QuizIcon, SparklesIcon, SunIcon } from "./Icons";

interface SidebarProps {
  tab: Tab;
  theme: Theme;
  onTabClick: (tab: Tab) => void;
  onToggleTheme: () => void;
}

const tabs: Array<{ key: Tab; label: string; icon: ReactNode }> = [
  { key: "home", label: "小测", icon: <QuizIcon /> },
  { key: "mistakes", label: "错题本", icon: <MistakeBookIcon /> },
  { key: "practice", label: "错题练习", icon: <SparklesIcon /> },
  { key: "format", label: "格式说明", icon: <InfoIcon /> },
  { key: "ai", label: "AI 设置", icon: <SparklesIcon /> }
];

export function Sidebar({ tab, theme, onTabClick, onToggleTheme }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="top">
        <h1>
          <LogoIcon />
          <span>随身小测</span>
        </h1>
      </div>
      <div className="tabs">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            className={item.key === tab ? "active" : undefined}
            data-tab={item.key}
            onClick={() => onTabClick(item.key)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      <div className="side-foot">
        <button type="button" className="icon-btn" id="themeBtn" title="切换深浅色" onClick={onToggleTheme}>
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
        <span className="side-tip">括号标注题型 · 空行分隔</span>
      </div>
    </aside>
  );
}
