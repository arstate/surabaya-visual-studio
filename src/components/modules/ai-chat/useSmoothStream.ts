"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { StreamTextStore } from "./ChatConversationStream";

export function useSmoothStream(opts: {
  onShowJumpBottomChange: (show: boolean) => void;
  loading: boolean;
  isEmpty: boolean;
  streamingMsgId: string | null;
  messagesLength: number;
}) {
  const { onShowJumpBottomChange, loading, isEmpty, streamingMsgId, messagesLength } = opts;

  const scrollRef = useRef<HTMLDivElement>(null);
  const streamContentRef = useRef<HTMLDivElement>(null);
  const autoFollowRef = useRef(true);
  const endRef = useRef<HTMLDivElement>(null);
  const streamPendingTextRef = useRef("");
  const streamVisibleTextRef = useRef("");
  const streamListenersRef = useRef<Set<() => void>>(new Set());
  const streamTimerRef = useRef<number | null>(null);
  const followRafRef = useRef<number | null>(null);
  const isStreamingRef = useRef(false);
  const programmaticScrollRef = useRef(false);
  const streamPendingWordWaitRef = useRef(0);

  const streamStore = useMemo<StreamTextStore>(
    () => ({
      get: () => streamVisibleTextRef.current,
      subscribe: (listener) => {
        streamListenersRef.current.add(listener);
        return () => {
          streamListenersRef.current.delete(listener);
        };
      },
    }),
    [],
  );

  const notifyStreamListeners = useCallback(() => {
    for (const listener of streamListenersRef.current) listener();
  }, []);

  // Scroll follower uses continuous exponential smoothing (time-scaled lerp) with sub-pixel
  // accumulation so auto-scroll glides smoothly instead of jumping per ResizeObserver tick.
  const scrollPosRef = useRef<number | null>(null);
  const lastScrollTsRef = useRef<number>(0);

  const scheduleScrollToBottom = useCallback(() => {
    if (!autoFollowRef.current || followRafRef.current !== null) return;
    lastScrollTsRef.current = performance.now();
    const tick = (now: number) => {
      followRafRef.current = null;
      const el = scrollRef.current;
      if (!el || !autoFollowRef.current) {
        scrollPosRef.current = null;
        return;
      }
      const target = Math.max(0, el.scrollHeight - el.clientHeight);
      const current = scrollPosRef.current !== null ? scrollPosRef.current : el.scrollTop;
      const diff = target - current;
      if (diff <= 0.5) {
        if (Math.abs(target - el.scrollTop) > 0.25) {
          programmaticScrollRef.current = true;
          el.scrollTop = target;
        }
        scrollPosRef.current = null;
        return;
      }
      const dt = Math.min(48, Math.max(8, now - lastScrollTsRef.current));
      lastScrollTsRef.current = now;
      // Exponential ease toward bottom: smooth on 60Hz/120Hz, fast catch-up on large jumps.
      const k = diff > 320 ? 0.018 : diff > 120 ? 0.011 : 0.0075;
      const alpha = 1 - Math.exp(-k * dt);
      const next = Math.min(target, current + diff * alpha);
      scrollPosRef.current = next;
      programmaticScrollRef.current = true;
      el.scrollTop = next;
      followRafRef.current = window.requestAnimationFrame(tick);
    };
    followRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const resetStreamBuffer = useCallback(() => {
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    streamPendingTextRef.current = "";
    streamVisibleTextRef.current = "";
    streamPendingWordWaitRef.current = 0;
    scrollPosRef.current = null;
    notifyStreamListeners();
  }, [notifyStreamListeners]);

  const drainStreamBuffer = useCallback((): string => {
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const full = streamVisibleTextRef.current + streamPendingTextRef.current;
    streamPendingTextRef.current = "";
    streamVisibleTextRef.current = full;
    return full;
  }, []);

  const flushStreamBuffer = useCallback(() => {
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const rem = streamPendingTextRef.current;
    streamPendingTextRef.current = "";
    if (rem) {
      streamVisibleTextRef.current += rem;
      notifyStreamListeners();
      scheduleScrollToBottom();
    }
  }, [notifyStreamListeners, scheduleScrollToBottom]);

  // Word-by-word batched streaming commit — emits complete words (never splits mid-word)
  // so text glides cleanly with zero word-wrap jumping or container stutter.
  const pumpStreamBuffer = useCallback(() => {
    streamTimerRef.current = null;
    const pending = streamPendingTextRef.current;
    if (!pending) return;

    const len = pending.length;
    let takeLen = 0;

    if (len > 260) {
      // Catch up fast on large bursts while still snapping to a word boundary.
      const ws = pending.indexOf(" ", Math.ceil(len * 0.22));
      takeLen = ws !== -1 ? ws + 1 : len;
    } else if (len > 110) {
      // Emit 2-3 whole words when buffer grows.
      const re = /\S+\s+/g;
      let count = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(pending)) !== null && count < 3) {
        takeLen = match.index + match[0].length;
        count += 1;
      }
    } else {
      // Emit exactly 1 complete word + trailing whitespace when available.
      const wordMatch = /^(\s*\S+\s+)/.exec(pending);
      if (wordMatch) {
        takeLen = wordMatch[1].length;
        streamPendingWordWaitRef.current = 0;
      } else {
        // Hold partial word briefly if more SSE bytes are still arriving; otherwise flush on newline/idle.
        const nl = pending.indexOf("\n");
        if (nl !== -1) {
          takeLen = nl + 1;
          streamPendingWordWaitRef.current = 0;
        } else if (streamPendingWordWaitRef.current < 2) {
          streamPendingWordWaitRef.current += 1;
          streamTimerRef.current = window.setTimeout(pumpStreamBuffer, 55);
          return;
        } else {
          takeLen = len;
          streamPendingWordWaitRef.current = 0;
        }
      }
    }

    if (takeLen <= 0) takeLen = len;

    const take = pending.slice(0, takeLen);
    streamPendingTextRef.current = pending.slice(takeLen);
    streamVisibleTextRef.current += take;
    notifyStreamListeners();
    scheduleScrollToBottom();

    if (streamPendingTextRef.current.length > 0) {
      const nextDelay = len > 180 ? 34 : len > 80 ? 48 : 68;
      streamTimerRef.current = window.setTimeout(pumpStreamBuffer, nextDelay);
    }
  }, [notifyStreamListeners, scheduleScrollToBottom]);

  const handleStreamScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Ignore programmatic scroll ticks emitted by our rAF follower so it doesn't falsely disable auto-follow.
    if (programmaticScrollRef.current) {
      programmaticScrollRef.current = false;
      return;
    }
    scrollPosRef.current = null;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < (isStreamingRef.current ? 160 : 72);
    autoFollowRef.current = nearBottom;
    onShowJumpBottomChange(!nearBottom);
  }, []);

  const jumpToBottom = useCallback(() => {
    autoFollowRef.current = true;
    scrollPosRef.current = null;
    onShowJumpBottomChange(false);
    scheduleScrollToBottom();
  }, [scheduleScrollToBottom]);

  // Pause auto-follow immediately when the user wheels/touches upward during streaming.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY < -2) {
        autoFollowRef.current = false;
        scrollPosRef.current = null;
        onShowJumpBottomChange(true);
      } else if (e.deltaY > 2) {
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        if (dist < 140) {
          autoFollowRef.current = true;
          scrollPosRef.current = null;
          onShowJumpBottomChange(false);
        }
      }
    };
    let lastTouchY: number | null = null;
    const onTouchStart = (e: TouchEvent) => {
      lastTouchY = e.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (lastTouchY !== null && y !== undefined && y - lastTouchY > 6) {
        autoFollowRef.current = false;
        scrollPosRef.current = null;
        onShowJumpBottomChange(true);
      }
      if (y !== undefined) lastTouchY = y;
    };
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, [isEmpty]);

  // Event-driven auto-scroll via ResizeObserver on stream content — zero 60fps idle polling loop.
  useEffect(() => {
    isStreamingRef.current = Boolean(streamingMsgId) || loading;
    if (isEmpty) return;
    const contentEl = streamContentRef.current;
    if (!contentEl) return;

    const ro = new ResizeObserver(() => {
      if (autoFollowRef.current) scheduleScrollToBottom();
    });
    ro.observe(contentEl);
    if (autoFollowRef.current && isStreamingRef.current) {
      scheduleScrollToBottom();
    }
    return () => {
      ro.disconnect();
    };
  }, [streamingMsgId, loading, isEmpty, scheduleScrollToBottom]);

  // Reset autoFollow when user sends a new message so it always follows from the very first frame.
  useEffect(() => {
    if (loading) {
      autoFollowRef.current = true;
      scrollPosRef.current = null;
      onShowJumpBottomChange(false);
    }
  }, [loading]);

  // Smooth one-shot scroll when a new user turn starts or finishes (non-streaming changes).
  useEffect(() => {
    if (!isEmpty && !streamingMsgId && autoFollowRef.current) {
      const id = window.requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el) return;
        const target = Math.max(0, el.scrollHeight - el.clientHeight);
        if (target - el.scrollTop > 4) {
          el.scrollTo({ top: target, behavior: "smooth" });
        }
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [messagesLength, loading, isEmpty, streamingMsgId]);

  useEffect(() => {
    return () => {
      if (streamTimerRef.current !== null) window.clearTimeout(streamTimerRef.current);
      if (followRafRef.current !== null) window.cancelAnimationFrame(followRafRef.current);
    };
  }, []);

  return {
    scrollRef,
    streamContentRef,
    endRef,
    autoFollowRef,
    isStreamingRef,
    streamPendingTextRef,
    streamVisibleTextRef,
    streamTimerRef,
    streamStore,
    scheduleScrollToBottom,
    resetStreamBuffer,
    drainStreamBuffer,
    flushStreamBuffer,
    pumpStreamBuffer,
    handleStreamScroll,
    jumpToBottom,
  };
}
