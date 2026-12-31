/**
 * SP用メニューアイテム
 *
 * アコーディオン対応
 */

"use client";

import { useState } from "react";
import { Link } from "@/components/Navigation/Link";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { InBlock } from "@/components/Layout/InBlock";

import { ACCORDION_TRANSITION, accordionVariants } from "../animations";
import { MenuItemLabel } from "../MenuItemLabel";
import { MenuItemLink } from "../MenuItemLink";
import { hasChildren, isActionItem, hasValidHref } from "../types";
import type { NavigationMenuItem } from "../types";

export type SpMenuItemProps = {
  readonly item: NavigationMenuItem;
  readonly showIcon?: boolean;
  readonly onNavigate?: () => void;
};

const styles = {
  action:
    "h-auto w-full justify-start px-3 py-2 text-left transition-colors hover:bg-muted hover:text-primary disabled:opacity-60",
  link: "block rounded-md px-3 py-2 transition-colors hover:bg-muted hover:text-primary",
  // 並び(flex・items-center・justify-between)は Flex の props
  trigger: "w-full rounded-md px-3 py-2 transition-colors hover:bg-muted hover:text-primary cursor-pointer",
  // 押せる広さは行の高さいっぱいの 40px 四方。行の余白(px-3 py-2)の上へ負の余白で広げ、矢印の位置・リンクの幅・行の高さは変えない
  arrow: "relative -mx-3 -my-2 size-10",
  childLink:
    "block rounded-md py-3 pl-8 pr-3 text-sm transition-colors hover:bg-muted hover:text-primary",
} as const;

export const SpMenuItem = ({ item, showIcon = true, onNavigate }: SpMenuItemProps) => {
  const [isExpanded, setIsExpanded] = useState(false);

  // 子メニューありの場合はアコーディオン
  if (hasChildren(item)) {
    const handleToggle = () => {
      setIsExpanded((prev) => !prev);
    };

    return (
      <Block>
        <Flex align="center" justify="between" className={styles.trigger} onClick={handleToggle}>
          {hasValidHref(item.href) ? (
            <Link
              href={item.href}
              onClick={(e) => {
                e.stopPropagation();
                onNavigate?.();
              }}
              className="flex-1"
            >
              <MenuItemLabel label={item.label} icon={item.icon} showIcon={showIcon} badge={item.badge} />
            </Link>
          ) : (
            <InBlock className="flex-1">
              <MenuItemLabel label={item.label} icon={item.icon} showIcon={showIcon} badge={item.badge} />
            </InBlock>
          )}
          <Button
            type="button"
            variant="none"
            size="none"
            aria-label={`${item.label}のメニュー`}
            aria-expanded={isExpanded}
            onClick={handleToggle}
            className={styles.arrow}
          >
            <ChevronDown
              className={`size-4 transition-transform ${isExpanded ? "rotate-180" : ""}`}
            />
          </Button>
        </Flex>

        <AnimatePresence>
          {isExpanded && (
            <motion.ul
              variants={accordionVariants}
              initial="hidden"
              animate="visible"
              exit="hidden"
              transition={ACCORDION_TRANSITION}
              className="overflow-hidden"
            >
              {item.children?.map((child) => (
                <li key={child.key}>
                  <SpMenuItemChild item={child} showIcon={showIcon} onNavigate={onNavigate} />
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </Block>
    );
  }

  // アクション（onClick）の場合
  if (isActionItem(item)) {
    const handleClick = () => {
      onNavigate?.();
      item.onClick?.();
    };

    return (
      <Button
        type="button"
        onClick={handleClick}
        disabled={item.disabled}
        variant="ghost"
        className={styles.action}
      >
        <MenuItemLabel label={item.label} icon={item.icon} showIcon={showIcon} badge={item.badge} />
      </Button>
    );
  }

  // 通常のリンク/非リンクアイテム
  return (
    <MenuItemLink href={item.href} className={styles.link} onClick={onNavigate}>
      <MenuItemLabel label={item.label} icon={item.icon} showIcon={showIcon} badge={item.badge} />
    </MenuItemLink>
  );
};

// 子アイテム用コンポーネント
type SpMenuItemChildProps = {
  readonly item: NavigationMenuItem;
  readonly showIcon?: boolean;
  readonly onNavigate?: () => void;
};

const SpMenuItemChild = ({ item, showIcon = true, onNavigate }: SpMenuItemChildProps) => (
  <MenuItemLink href={item.href} className={styles.childLink} onClick={onNavigate}>
    <MenuItemLabel label={item.label} icon={item.icon} showIcon={showIcon} badge={item.badge} />
  </MenuItemLink>
);
