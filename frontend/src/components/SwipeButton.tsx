/*
 * From Uiverse.io by BHARGAVPATEL1244 - https://uiverse.io/BHARGAVPATEL1244/great-catfish-18
 * MIT License, Copyright (c) BHARGAVPATEL1244
 */

"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";

import "./SwipeButton.css";

interface BaseProps {
  children: ReactNode;
  size?: "md" | "sm";
  className?: string;
}

interface LinkSwipeButtonProps extends BaseProps {
  href: string;
  onClick?: () => void;
}

interface ActionSwipeButtonProps
  extends BaseProps,
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className"> {
  href?: undefined;
}

export type SwipeButtonProps = LinkSwipeButtonProps | ActionSwipeButtonProps;

export function SwipeButton(props: SwipeButtonProps) {
  const { children, size = "md", className = "" } = props;
  const classes = `cc-uiverse-btn${size === "sm" ? " cc-uiverse-btn--sm" : ""}${className ? ` ${className}` : ""}`;

  if (typeof props.href === "string") {
    return (
      <Link href={props.href} onClick={props.onClick} className={classes}>
        <span className="cc-uiverse-btn__content">{children}</span>
      </Link>
    );
  }

  const {
    children: _c,
    size: _s,
    className: _cl,
    href: _h,
    type = "button",
    ...rest
  } = props;
  void _c;
  void _s;
  void _cl;
  void _h;

  return (
    <button type={type} className={classes} {...rest}>
      <span className="cc-uiverse-btn__content">{children}</span>
    </button>
  );
}
