const { useState, useEffect, useMemo, useRef } = React;
const { CATEGORIES, MENU_ITEMS, INITIAL_ORDERS, NEXT_TOKEN_START } = window.CANTEEN_DATA;

const STORAGE_KEY = 'canteenq_state_v1';
const FALLBACK_FOOD_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FF6B35"/><stop offset="100%" stop-color="#FFF0E9"/></linearGradient></defs><rect width="800" height="500" fill="url(#g)"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" font-size="84">🍽️</text></svg>`
  );

// Subtle notification chime using Web Audio API (no external audio file needed)
function playReadyChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 880]; // D5 -> A5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
    });
  } catch (e) {
    // Ignore audio errors if autoplay policy blocks it
  }
}

// FSSAI Veg / Non-Veg Dot Indicator
function VegBadge({ isVeg, size = 'sm' }) {
  const boxSize = size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';
  const dotSize = size === 'lg' ? 'w-2.5 h-2.5' : 'w-2 h-2';
  return (
    <span
      title={isVeg ? 'Veg' : 'Non-Veg'}
      className={`inline-flex items-center justify-center ${boxSize} rounded-[4px] border-[1.5px] flex-shrink-0 ${
        isVeg ? 'border-emerald-600 bg-white' : 'border-red-600 bg-white'
      }`}
    >
      <span
        className={`${dotSize} rounded-full ${isVeg ? 'bg-emerald-600' : 'bg-red-600'}`}
      />
    </span>
  );
}

// 3-Step Order Progress Bar: Ordered -> Cooking -> Ready to Pick
function OrderProgressBar({ status }) {
  const steps = ['Ordered', 'Cooking', 'Ready to Pick'];
  const normalizedStatus = status === 'Picked Up' ? 'Ready to Pick' : status;
  const activeIdx = Math.max(0, steps.indexOf(normalizedStatus));
  const progressPercent = activeIdx === 0 ? 18 : activeIdx === 1 ? 58 : 100;

  return (
    <div className="w-full">
      <div className="relative h-2.5 bg-brand-creamDark rounded-full overflow-hidden mb-3 border border-brand-border">
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${
            activeIdx === 2
              ? 'bg-emerald-500'
              : activeIdx === 1
              ? 'cooking-shimmer'
              : 'bg-brand-orange'
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        {steps.map((step, idx) => {
          const isCompleted = idx < activeIdx || (idx === 2 && activeIdx === 2);
          const isCurrent = idx === activeIdx;
          return (
            <div
              key={step}
              className={`flex flex-col ${
                idx === 0 ? 'items-start' : idx === 1 ? 'items-center' : 'items-end'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold transition-all ${
                    isCompleted
                      ? 'bg-emerald-500 text-white'
                      : isCurrent
                      ? 'bg-brand-orange text-white ring-4 ring-brand-orange/20'
                      : 'bg-brand-creamDark text-brand-brownMuted border border-brand-border'
                  }`}
                >
                  {isCompleted ? '✓' : idx + 1}
                </span>
                <span
                  className={`font-semibold ${
                    isCompleted
                      ? 'text-emerald-700'
                      : isCurrent
                      ? 'text-brand-orange'
                      : 'text-brand-brownMuted/70'
                  }`}
                >
                  {step}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Helper for human-readable preparation summary on Token Screen
function getPreparingSummary(items) {
  if (!items || items.length === 0) return 'Your order is being prepared...';
  const firstItem = items[0].name;
  // Shorten to snappy recognizable dish keyword if Maggi etc.
  const shortName = firstItem.toLowerCase().includes('maggi') ? 'Maggi' : firstItem;
  if (items.length === 1) {
    return `Your ${shortName} is being prepared...`;
  }
  return `Your ${shortName} & ${items.length - 1} more ${
    items.length - 1 === 1 ? 'item' : 'items'
  } are being prepared...`;
}

function App() {
  // Load persisted state or fall back to initial demo data
  const loadSaved = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return null;
  };
  const saved = useMemo(() => loadSaved(), []);

  const [mode, setMode] = useState(saved?.mode || 'student'); // 'student' | 'owner'
  const [studentTab, setStudentTab] = useState('home'); // 'home' | 'cart' | 'orders'
  const [cart, setCart] = useState(saved?.cart || []);
  const [orders, setOrders] = useState(saved?.orders || INITIAL_ORDERS);
  const [nextToken, setNextToken] = useState(saved?.nextToken || NEXT_TOKEN_START);
  const [notifications, setNotifications] = useState(saved?.notifications || []);

  // Home screen filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);

  // Lunch Break countdown timer (starts at 30 mins = 1800 seconds)
  const [breakSecondsLeft, setBreakSecondsLeft] = useState(1800);

  // Cart checkout options
  const [pickupSlot, setPickupSlot] = useState('Now'); // 'Now' | 'After 15 mins'
  const [paymentMethod, setPaymentMethod] = useState('Fake UPI'); // 'Fake UPI' | 'Pay at Counter'
  const [upiApp, setUpiApp] = useState('GPay');
  const [orderNote, setOrderNote] = useState('');
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  // Modals & Toasts
  const [selectedFood, setSelectedFood] = useState(null);
  const [activeTokenOrderId, setActiveTokenOrderId] = useState(null);
  const [toast, setToast] = useState(null);
  const [ownerFilter, setOwnerFilter] = useState('All');

  const toastTimerRef = useRef(null);

  const showToast = (message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4500);
  };

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ mode, cart, orders, nextToken, notifications })
      );
    } catch (e) {}
  }, [mode, cart, orders, nextToken, notifications]);

  // Live Lunch Break countdown ticker
  useEffect(() => {
    const timer = setInterval(() => {
      setBreakSecondsLeft((prev) => (prev > 0 ? prev - 1 : 1800));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const breakMinsCeil = Math.ceil(breakSecondsLeft / 60);
  const breakMM = String(Math.floor(breakSecondsLeft / 60)).padStart(2, '0');
  const breakSS = String(breakSecondsLeft % 60).padStart(2, '0');

  // Derived cart helpers
  const cartQtyMap = useMemo(() => {
    const map = {};
    cart.forEach((c) => {
      map[c.id] = c.qty;
    });
    return map;
  }, [cart]);

  const cartItemCount = useMemo(() => cart.reduce((acc, c) => acc + c.qty, 0), [cart]);
  const cartTotal = useMemo(() => cart.reduce((acc, c) => acc + c.price * c.qty, 0), [cart]);

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) => (c.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { ...item, qty: 1 }];
    });
  };

  const updateCartQty = (id, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.id === id ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const removeFromCart = (id) => {
    setCart((prev) => prev.filter((c) => c.id !== id));
  };

  // Filtered menu items
  const filteredMenu = useMemo(() => {
    return MENU_ITEMS.filter((item) => {
      const matchesCat = selectedCategory === 'All' || item.category === selectedCategory;
      const matchesVeg = !vegOnly || item.isVeg;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q);
      return matchesCat && matchesVeg && matchesSearch;
    });
  }, [selectedCategory, vegOnly, searchQuery]);

  // Canteen crowd level computed from active pending/cooking orders
  const activeKitchenOrders = useMemo(
    () => orders.filter((o) => o.status === 'Ordered' || o.status === 'Cooking'),
    [orders]
  );

  const crowdBanner = useMemo(() => {
    const count = activeKitchenOrders.length;
    if (count <= 3) {
      return {
        text: 'Low Crowd - Best time to order 🟢',
        sub: `${count} active ${count === 1 ? 'order' : 'orders'} in kitchen • Fast prep (~8 min)`,
        bg: 'bg-emerald-50 border-emerald-200',
        textCol: 'text-emerald-900',
      };
    }
    if (count <= 6) {
      return {
        text: 'Moderate Crowd - Order ahead 🟡',
        sub: `${count} active orders in kitchen • Est. wait ~12 min`,
        bg: 'bg-amber-50 border-amber-200',
        textCol: 'text-amber-900',
      };
    }
    return {
      text: 'High Rush - Pre-order to skip queue 🔴',
      sub: `${count} orders in kitchen • Choose +15 min slot`,
      bg: 'bg-red-50 border-red-200',
      textCol: 'text-red-900',
    };
  }, [activeKitchenOrders.length]);

  // Student orders (Priya)
  const priyaOrders = useMemo(
    () => orders.filter((o) => o.isCurrentStudent),
    [orders]
  );

  const unreadReadyCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const activeTokenOrder = useMemo(
    () => orders.find((o) => o.id === activeTokenOrderId) || null,
    [orders, activeTokenOrderId]
  );

  // Place Order flow
  const handlePlaceOrder = () => {
    if (cart.length === 0 || isPlacingOrder) return;
    setIsPlacingOrder(true);

    const delay = paymentMethod === 'Fake UPI' ? 900 : 450;
    setTimeout(() => {
      const assignedToken = nextToken;
      const nowTime = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const newOrder = {
        id: `ord-${Date.now()}`,
        token: assignedToken,
        studentName: 'Priya',
        isCurrentStudent: true,
        items: cart.map((c) => ({
          id: c.id,
          name: c.name,
          price: c.price,
          qty: c.qty,
          isVeg: c.isVeg,
          image: c.image,
        })),
        total: cartTotal,
        pickupSlot,
        paymentMethod: paymentMethod === 'Fake UPI' ? `UPI (${upiApp})` : 'Pay at Counter',
        paymentStatus: paymentMethod === 'Fake UPI' ? 'Paid' : 'Pay at Counter',
        status: 'Ordered',
        note: orderNote.trim(),
        createdAt: nowTime,
        counter: assignedToken % 2 === 0 ? 'Counter 2' : 'Counter 1',
      };

      setOrders((prev) => [newOrder, ...prev]);
      setNextToken((t) => t + 1);
      setCart([]);
      setOrderNote('');
      setIsPlacingOrder(false);
      setActiveTokenOrderId(newOrder.id);
      setStudentTab('orders');
      showToast(`Order placed! Token #${assignedToken} confirmed.`, 'success');
    }, delay);
  };

  // Canteen Owner status transitions
  const updateOrderStatus = (orderId, newStatus) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return;

    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );

    if (newStatus === 'Ready to Pick') {
      playReadyChime();
      if (targetOrder.isCurrentStudent) {
        const notif = {
          id: `notif-${Date.now()}`,
          token: targetOrder.token,
          counter: targetOrder.counter,
          message: `Token #${targetOrder.token} is Ready to Pick! Collect from ${targetOrder.counter}.`,
          read: false,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setNotifications((prev) => [notif, ...prev]);
        showToast(
          `🔔 Notification sent to Priya: Token #${targetOrder.token} is Ready!`,
          'ready'
        );
      } else {
        showToast(
          `Token #${targetOrder.token} (${targetOrder.studentName}) marked Ready!`,
          'ready'
        );
      }
    } else if (newStatus === 'Cooking') {
      showToast(`Token #${targetOrder.token} moved to Cooking`, 'info');
    } else if (newStatus === 'Picked Up') {
      showToast(`Token #${targetOrder.token} completed & picked up`, 'success');
    }
  };

  // Admin KPI stats
  const ownerStats = useMemo(() => {
    const totalOrdersToday = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + o.total, 0);
    const activeCount = orders.filter(
      (o) => o.status === 'Ordered' || o.status === 'Cooking'
    ).length;
    const readyCount = orders.filter((o) => o.status === 'Ready to Pick').length;
    return { totalOrdersToday, totalRevenue, activeCount, readyCount };
  }, [orders]);

  const filteredOwnerOrders = useMemo(() => {
    if (ownerFilter === 'All') return orders;
    if (ownerFilter === 'Active')
      return orders.filter((o) => o.status === 'Ordered' || o.status === 'Cooking');
    return orders.filter((o) => o.status === ownerFilter);
  }, [orders, ownerFilter]);

  const handleReorder = (order) => {
    order.items.forEach((it) => {
      const fullItem = MENU_ITEMS.find((m) => m.id === it.id);
      if (fullItem) {
        setCart((prev) => {
          const exists = prev.find((c) => c.id === fullItem.id);
          if (exists) {
            return prev.map((c) =>
              c.id === fullItem.id ? { ...c, qty: c.qty + it.qty } : c
            );
          }
          return [...prev, { ...fullItem, qty: it.qty }];
        });
      }
    });
    setStudentTab('cart');
    showToast(`Added items from Token #${order.token} to Cart`, 'success');
  };

  const resetDemo = () => {
    localStorage.removeItem(STORAGE_KEY);
    setCart([]);
    setOrders(INITIAL_ORDERS);
    setNextToken(NEXT_TOKEN_START);
    setNotifications([]);
    setActiveTokenOrderId(null);
    showToast('Demo data reset! Next order will be TOKEN #12.', 'info');
  };

  const markNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream text-brand-brown">
      {/* Live Floating Toast Notification */}
      {toast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-50 animate-slide-up">
          <div
            className={`rounded-2xl px-4 py-3.5 shadow-float border flex items-start gap-3 ${
              toast.type === 'ready'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : toast.type === 'success'
                ? 'bg-brand-brown text-white border-brand-brown'
                : 'bg-white text-brand-brown border-brand-border'
            }`}
          >
            <span className="text-lg leading-none mt-0.5">
              {toast.type === 'ready' ? '🔔' : toast.type === 'success' ? '✨' : 'ℹ️'}
            </span>
            <p className="text-sm font-medium flex-1 leading-snug">{toast.message}</p>
            <button
              onClick={() => setToast(null)}
              className="opacity-80 hover:opacity-100 text-sm font-bold px-1"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Top Sticky Navbar */}
      <header className="sticky top-0 z-40 bg-brand-cream/95 backdrop-blur-md border-b border-brand-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Logo */}
          <button
            onClick={() => {
              setMode('student');
              setStudentTab('home');
            }}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="w-10 h-10 rounded-2xl bg-brand-orange text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
              <span className="font-heading font-extrabold text-lg tracking-tight">Q</span>
            </div>
            <div>
              <div className="font-heading font-extrabold text-lg sm:text-xl leading-none tracking-tight text-brand-brown">
                Canteen<span className="text-brand-orange">Q</span>
              </div>
              <div className="text-[11px] font-medium text-brand-brownMuted">
                Skip The Queue
              </div>
            </div>
          </button>

          {/* Desktop Center Navigation (Student Mode) */}
          {mode === 'student' && (
            <nav className="hidden md:flex items-center gap-1.5 bg-brand-creamDark/70 p-1 rounded-2xl border border-brand-border">
              {[
                { id: 'home', label: 'Menu', icon: '🍽️' },
                { id: 'cart', label: `Cart${cartItemCount ? ` (${cartItemCount})` : ''}`, icon: '🛒' },
                { id: 'orders', label: 'My Orders', icon: '🎫' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setStudentTab(tab.id);
                    if (tab.id === 'orders') markNotificationsRead();
                  }}
                  className={`px-4 py-1.5 rounded-xl text-sm font-semibold transition-all flex items-center gap-1.5 ${
                    studentTab === tab.id
                      ? 'bg-white text-brand-orange shadow-sm'
                      : 'text-brand-brownMuted hover:text-brand-brown'
                  }`}
                >
                  <span>{tab.icon}</span>
                  <span>{tab.label}</span>
                  {tab.id === 'orders' && unreadReadyCount > 0 && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </button>
              ))}
            </nav>
          )}

          {/* Right Action Controls: Notifications + Mode Toggle */}
          <div className="flex items-center gap-2 sm:gap-3">
            {mode === 'student' && (
              <button
                onClick={() => {
                  setStudentTab('orders');
                  markNotificationsRead();
                }}
                title="Order notifications"
                className="relative p-2.5 rounded-xl bg-white border border-brand-border hover:border-brand-orange/50 transition-colors shadow-sm"
              >
                <svg className="w-5 h-5 text-brand-brown" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
                {unreadReadyCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shadow">
                    {unreadReadyCount}
                  </span>
                )}
              </button>
            )}

            <button
              onClick={() => setMode((m) => (m === 'student' ? 'owner' : 'student'))}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 shadow-sm border ${
                mode === 'owner'
                  ? 'bg-brand-brown text-white border-brand-brown hover:bg-brand-brown/90'
                  : 'bg-brand-orangeLight text-brand-orangeDark border-brand-orange/30 hover:bg-brand-orange hover:text-white'
              }`}
            >
              <span>{mode === 'owner' ? '🎓' : '👨‍🍳'}</span>
              <span>{mode === 'owner' ? 'Student View' : 'Canteen Owner Mode'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 pb-28 md:pb-12">
        {mode === 'student' ? (
          <>
            {/* Student Ready Notification Banner */}
            {notifications.some((n) => !n.read) && (
              <div className="mb-5 rounded-2xl bg-emerald-600 text-white p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-slide-up">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-xl">
                    🔔
                  </div>
                  <div>
                    <p className="font-heading font-bold text-base">
                      {notifications.find((n) => !n.read)?.message}
                    </p>
                    <p className="text-xs text-emerald-100">
                      Show your token screen at the pickup desk.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setStudentTab('orders');
                    markNotificationsRead();
                  }}
                  className="px-4 py-2 rounded-xl bg-white text-emerald-700 font-bold text-xs sm:text-sm hover:bg-emerald-50 transition-colors self-start sm:self-center"
                >
                  View Order
                </button>
              </div>
            )}

            {/* ================= HOME SCREEN ================= */}
            {studentTab === 'home' && (
              <div className="space-y-6 animate-slide-up">
                {/* Top Greeting + Lunch Break Timer + Live Crowd Banner */}
                <section className="rounded-3xl bg-white border border-brand-border p-5 sm:p-6 shadow-card">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-brand-orange bg-brand-orangeLight px-3 py-1 rounded-full mb-2">
                        <span>🏫 Campus Central Canteen</span>
                        <span>•</span>
                        <span>Counter 1 & 2</span>
                      </div>
                      <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-brand-brown tracking-tight">
                        Hi, Priya 👋
                      </h1>
                      <p className="text-sm text-brand-brownMuted mt-1">
                        Pre-order your lunch now and pick it up hot without waiting in line.
                      </p>
                    </div>

                    {/* Lunch Break Timer Card */}
                    <div className="flex items-center gap-3 bg-brand-creamDark border border-brand-border rounded-2xl px-4 py-3 self-start md:self-auto">
                      <div className="w-10 h-10 rounded-xl bg-brand-orange text-white flex items-center justify-center text-lg shadow-sm">
                        ⏱️
                      </div>
                      <div>
                        <div className="font-heading font-bold text-sm sm:text-base text-brand-brown">
                          Lunch Break - {breakMinsCeil} mins left
                        </div>
                        <div className="text-xs text-brand-brownMuted flex items-center gap-1.5">
                          <span className="inline-block w-2 h-2 rounded-full bg-brand-orange animate-pulse" />
                          <span>Live countdown: {breakMM}:{breakSS}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live Canteen Status Banner */}
                  <div
                    className={`mt-4 rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${crowdBanner.bg}`}
                  >
                    <div className={`font-semibold text-sm sm:text-base ${crowdBanner.textCol}`}>
                      {crowdBanner.text}
                    </div>
                    <div className={`text-xs font-medium opacity-85 ${crowdBanner.textCol}`}>
                      {crowdBanner.sub}
                    </div>
                  </div>
                </section>

                {/* Search Bar & Veg Filter */}
                <section className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-brownMuted">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
                      </svg>
                    </span>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Maggi, Chai, Sandwich..."
                      className="w-full pl-12 pr-10 py-3.5 rounded-2xl bg-white border border-brand-border shadow-card focus:outline-none focus:ring-2 focus:ring-brand-orange/40 focus:border-brand-orange text-sm sm:text-base placeholder:text-brand-brownMuted/60"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-brand-creamDark text-brand-brownMuted hover:text-brand-brown text-xs font-bold flex items-center justify-center"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <button
                    onClick={() => setVegOnly((v) => !v)}
                    className={`px-4 py-3 rounded-2xl border font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-card ${
                      vegOnly
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-brand-brown border-brand-border hover:border-emerald-500'
                    }`}
                  >
                    <VegBadge isVeg={true} />
                    <span>Pure Veg</span>
                  </button>
                </section>

                {/* Category Filter Pills */}
                <section className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
                  {CATEGORIES.map((cat) => {
                    const active = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`px-4 py-2.5 rounded-2xl text-sm font-semibold whitespace-nowrap transition-all flex items-center gap-2 border ${
                          active
                            ? 'bg-brand-orange text-white border-brand-orange shadow-md shadow-brand-orange/25'
                            : 'bg-white text-brand-brown border-brand-border hover:border-brand-orange/40'
                        }`}
                      >
                        <span>{cat.emoji}</span>
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </section>

                {/* Menu Grid */}
                <section>
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-heading font-bold text-xl text-brand-brown">
                      {selectedCategory === 'All' ? 'Popular on Campus' : selectedCategory}
                    </h2>
                    <span className="text-xs font-medium text-brand-brownMuted">
                      {filteredMenu.length} {filteredMenu.length === 1 ? 'dish' : 'dishes'} available
                    </span>
                  </div>

                  {filteredMenu.length === 0 ? (
                    <div className="rounded-3xl bg-white border border-brand-border p-10 text-center shadow-card">
                      <div className="text-4xl mb-3">🍽️</div>
                      <h3 className="font-heading font-bold text-lg text-brand-brown">
                        No matching dishes found
                      </h3>
                      <p className="text-sm text-brand-brownMuted mt-1 mb-4">
                        Try searching for Maggi, Chai, Dosa, or clear your filters.
                      </p>
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory('All');
                          setVegOnly(false);
                        }}
                        className="px-5 py-2.5 rounded-xl bg-brand-orange text-white font-semibold text-sm"
                      >
                        Reset Filters
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {filteredMenu.map((item) => {
                        const qty = cartQtyMap[item.id] || 0;
                        return (
                          <article
                            key={item.id}
                            className="group rounded-3xl bg-white border border-brand-border shadow-card hover:shadow-cardHover transition-all duration-300 overflow-hidden flex flex-col"
                          >
                            {/* Big Food Image */}
                            <div
                              onClick={() => setSelectedFood(item)}
                              className="relative h-48 overflow-hidden cursor-pointer bg-brand-creamDark"
                            >
                              <img
                                src={item.image}
                                alt={item.name}
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = FALLBACK_FOOD_IMG;
                                }}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/15" />

                              {/* Bestseller badge */}
                              {item.bestseller && (
                                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-brand-orange text-white text-[11px] font-bold tracking-wide shadow">
                                  🔥 Bestseller
                                </span>
                              )}

                              {/* Ready in X min badge */}
                              <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-brand-cream/95 text-brand-brown text-[11px] font-bold shadow flex items-center gap-1">
                                <span>⏱</span>
                                <span>{item.prepTime}</span>
                              </span>

                              {/* Rating pill */}
                              <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-xl bg-white/95 backdrop-blur-sm text-brand-brown text-xs font-bold flex items-center gap-1 shadow">
                                <span className="text-amber-500">★</span>
                                <span>{item.rating}</span>
                                <span className="text-brand-brownMuted font-normal">
                                  ({item.reviews})
                                </span>
                              </div>
                            </div>

                            {/* Card Body */}
                            <div className="p-4 sm:p-5 flex-1 flex flex-col">
                              <div
                                onClick={() => setSelectedFood(item)}
                                className="cursor-pointer flex-1"
                              >
                                <div className="flex items-start gap-2">
                                  <div className="mt-1">
                                    <VegBadge isVeg={item.isVeg} />
                                  </div>
                                  <h3 className="font-heading font-bold text-base sm:text-lg text-brand-brown leading-snug group-hover:text-brand-orange transition-colors">
                                    {item.name}
                                  </h3>
                                </div>
                                <p className="text-xs sm:text-sm text-brand-brownMuted mt-1.5 line-clamp-2 leading-relaxed">
                                  {item.description}
                                </p>
                              </div>

                              {/* Price + Add/Stepper */}
                              <div className="mt-4 pt-3 border-t border-brand-border/70 flex items-center justify-between gap-3">
                                <div>
                                  <span className="font-heading font-extrabold text-lg text-brand-brown">
                                    ₹{item.price}
                                  </span>
                                  <span className="block text-[11px] text-brand-brownMuted">
                                    {item.category}
                                  </span>
                                </div>

                                {qty === 0 ? (
                                  <button
                                    onClick={() => addToCart(item)}
                                    className="px-5 py-2 rounded-xl bg-brand-orangeLight text-brand-orangeDark border border-brand-orange/30 font-heading font-bold text-sm hover:bg-brand-orange hover:text-white transition-all active:scale-95"
                                  >
                                    ADD +
                                  </button>
                                ) : (
                                  <div className="flex items-center bg-brand-orange text-white rounded-xl shadow-sm overflow-hidden">
                                    <button
                                      onClick={() => updateCartQty(item.id, -1)}
                                      className="px-3 py-2 font-bold hover:bg-brand-orangeDark transition-colors"
                                      aria-label="Decrease quantity"
                                    >
                                      −
                                    </button>
                                    <span className="px-2.5 font-heading font-bold text-sm min-w-[24px] text-center">
                                      {qty}
                                    </span>
                                    <button
                                      onClick={() => updateCartQty(item.id, 1)}
                                      className="px-3 py-2 font-bold hover:bg-brand-orangeDark transition-colors"
                                      aria-label="Increase quantity"
                                    >
                                      +
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ================= CART & CHECKOUT PAGE ================= */}
            {studentTab === 'cart' && (
              <div className="max-w-3xl mx-auto space-y-6 animate-slide-up">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="font-heading font-extrabold text-2xl text-brand-brown">
                      Your Canteen Cart
                    </h1>
                    <p className="text-sm text-brand-brownMuted">
                      Review items, choose pickup slot & skip the queue
                    </p>
                  </div>
                  <button
                    onClick={() => setStudentTab('home')}
                    className="text-sm font-semibold text-brand-orange hover:underline"
                  >
                    + Add more items
                  </button>
                </div>

                {cart.length === 0 ? (
                  <div className="rounded-3xl bg-white border border-brand-border p-10 text-center shadow-card">
                    <div className="text-5xl mb-3">🛒</div>
                    <h2 className="font-heading font-bold text-xl text-brand-brown">
                      Your cart is hungry!
                    </h2>
                    <p className="text-sm text-brand-brownMuted mt-1 mb-5">
                      Add hot Maggi, Kulhad Chai, or a Masala Dosa to get started.
                    </p>
                    <button
                      onClick={() => setStudentTab('home')}
                      className="px-6 py-3 rounded-2xl bg-brand-orange text-white font-heading font-bold text-sm shadow-md shadow-brand-orange/25 hover:bg-brand-orangeDark transition-colors"
                    >
                      Explore Menu
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Cart Items Card */}
                    <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card space-y-4">
                      {cart.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3.5 pb-4 border-b border-brand-border/70 last:border-b-0 last:pb-0"
                        >
                          <img
                            src={item.image}
                            alt={item.name}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = FALLBACK_FOOD_IMG;
                            }}
                            className="w-16 h-16 rounded-2xl object-cover flex-shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <VegBadge isVeg={item.isVeg} />
                              <h3 className="font-heading font-bold text-sm sm:text-base text-brand-brown truncate">
                                {item.name}
                              </h3>
                            </div>
                            <p className="text-xs text-brand-brownMuted mt-0.5">
                              ₹{item.price} each • {item.prepTime}
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="flex items-center bg-brand-orangeLight border border-brand-orange/30 rounded-xl overflow-hidden">
                              <button
                                onClick={() => updateCartQty(item.id, -1)}
                                className="px-2.5 py-1.5 text-brand-orangeDark font-bold hover:bg-brand-orange hover:text-white transition-colors"
                              >
                                −
                              </button>
                              <span className="px-2 font-heading font-bold text-sm text-brand-brown">
                                {item.qty}
                              </span>
                              <button
                                onClick={() => updateCartQty(item.id, 1)}
                                className="px-2.5 py-1.5 text-brand-orangeDark font-bold hover:bg-brand-orange hover:text-white transition-colors"
                              >
                                +
                              </button>
                            </div>
                            <div className="w-14 text-right font-heading font-bold text-brand-brown">
                              ₹{item.price * item.qty}
                            </div>
                            <button
                              onClick={() => removeFromCart(item.id)}
                              title="Remove item"
                              className="text-brand-brownMuted hover:text-red-600 text-sm p-1"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      ))}

                      {/* Cooking Note */}
                      <div className="pt-2">
                        <label className="block text-xs font-semibold text-brand-brownMuted mb-1.5">
                          Cooking Instructions (Optional)
                        </label>
                        <input
                          type="text"
                          value={orderNote}
                          onChange={(e) => setOrderNote(e.target.value)}
                          placeholder="e.g., Extra spicy Maggi, less sugar in chai..."
                          className="w-full px-4 py-2.5 rounded-xl bg-brand-cream border border-brand-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
                        />
                      </div>
                    </div>

                    {/* Pick-up Time Selection */}
                    <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card">
                      <h2 className="font-heading font-bold text-base text-brand-brown mb-3 flex items-center gap-2">
                        <span>⏰</span>
                        <span>Pick-up Time</span>
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          {
                            id: 'Now',
                            title: 'Now',
                            desc: 'Start cooking immediately (~8-10 min)',
                            badge: 'Fastest',
                          },
                          {
                            id: 'After 15 mins',
                            title: 'After 15 mins',
                            desc: 'Ready right when your lecture ends',
                            badge: 'Scheduled',
                          },
                        ].map((slot) => {
                          const selected = pickupSlot === slot.id;
                          return (
                            <button
                              key={slot.id}
                              onClick={() => setPickupSlot(slot.id)}
                              className={`text-left p-4 rounded-2xl border-2 transition-all ${
                                selected
                                  ? 'border-brand-orange bg-brand-orangeLight/60'
                                  : 'border-brand-border bg-brand-cream/40 hover:border-brand-orange/40'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-heading font-bold text-brand-brown">
                                  {slot.title}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                                    selected
                                      ? 'bg-brand-orange text-white'
                                      : 'bg-brand-creamDark text-brand-brownMuted'
                                  }`}
                                >
                                  {slot.badge}
                                </span>
                              </div>
                              <p className="text-xs text-brand-brownMuted mt-1">{slot.desc}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Payment Options */}
                    <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card">
                      <h2 className="font-heading font-bold text-base text-brand-brown mb-3 flex items-center gap-2">
                        <span>💳</span>
                        <span>Payment Method</span>
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          onClick={() => setPaymentMethod('Fake UPI')}
                          className={`text-left p-4 rounded-2xl border-2 transition-all ${
                            paymentMethod === 'Fake UPI'
                              ? 'border-brand-orange bg-brand-orangeLight/60'
                              : 'border-brand-border bg-brand-cream/40 hover:border-brand-orange/40'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-heading font-bold text-brand-brown">
                              Instant UPI (Demo)
                            </span>
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              Instant Token
                            </span>
                          </div>
                          <p className="text-xs text-brand-brownMuted mt-1">
                            Pay via GPay, PhonePe or Paytm (priya@okaxis)
                          </p>
                        </button>

                        <button
                          onClick={() => setPaymentMethod('Pay at Counter')}
                          className={`text-left p-4 rounded-2xl border-2 transition-all ${
                            paymentMethod === 'Pay at Counter'
                              ? 'border-brand-orange bg-brand-orangeLight/60'
                              : 'border-brand-border bg-brand-cream/40 hover:border-brand-orange/40'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-heading font-bold text-brand-brown">
                              Pay at Counter
                            </span>
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-brand-creamDark text-brand-brownMuted">
                              Cash / QR
                            </span>
                          </div>
                          <p className="text-xs text-brand-brownMuted mt-1">
                            Pay when picking up Token #{nextToken}
                          </p>
                        </button>
                      </div>

                      {paymentMethod === 'Fake UPI' && (
                        <div className="mt-3 p-3 rounded-2xl bg-brand-cream border border-brand-border flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-brand-brownMuted">
                            Choose UPI App:
                          </span>
                          <div className="flex gap-2">
                            {['GPay', 'PhonePe', 'Paytm'].map((app) => (
                              <button
                                key={app}
                                onClick={() => setUpiApp(app)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                                  upiApp === app
                                    ? 'bg-brand-brown text-white border-brand-brown'
                                    : 'bg-white text-brand-brown border-brand-border'
                                }`}
                              >
                                {app}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Bill Summary & Place Order CTA */}
                    <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card space-y-3">
                      <div className="flex justify-between text-sm text-brand-brownMuted">
                        <span>Item Total ({cartItemCount} items)</span>
                        <span>₹{cartTotal}</span>
                      </div>
                      <div className="flex justify-between text-sm text-brand-brownMuted">
                        <span>Queue Skip Convenience Fee</span>
                        <span className="text-emerald-600 font-semibold">FREE</span>
                      </div>
                      <div className="border-t border-brand-border pt-3 flex justify-between items-center">
                        <span className="font-heading font-bold text-lg text-brand-brown">
                          Total Payable
                        </span>
                        <span className="font-heading font-extrabold text-2xl text-brand-orange">
                          ₹{cartTotal}
                        </span>
                      </div>

                      <button
                        onClick={handlePlaceOrder}
                        disabled={isPlacingOrder}
                        className="w-full mt-2 py-4 rounded-2xl bg-brand-orange hover:bg-brand-orangeDark text-white font-heading font-bold text-base sm:text-lg shadow-lg shadow-brand-orange/30 transition-all active:scale-[0.99] disabled:opacity-70 flex items-center justify-center gap-2"
                      >
                        {isPlacingOrder ? (
                          <>
                            <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            <span>
                              {paymentMethod === 'Fake UPI'
                                ? `Verifying ${upiApp} Payment...`
                                : 'Generating Your Token...'}
                            </span>
                          </>
                        ) : (
                          <>
                            <span>Place Order • ₹{cartTotal}</span>
                            <span>→</span>
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ================= MY ORDERS PAGE ================= */}
            {studentTab === 'orders' && (
              <div className="max-w-3xl mx-auto space-y-5 animate-slide-up">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="font-heading font-extrabold text-2xl text-brand-brown">
                      My Orders
                    </h1>
                    <p className="text-sm text-brand-brownMuted">
                      Live token status & pickup counter updates
                    </p>
                  </div>
                  <button
                    onClick={() => setStudentTab('home')}
                    className="px-4 py-2 rounded-xl bg-brand-orangeLight text-brand-orangeDark font-semibold text-xs sm:text-sm"
                  >
                    + New Order
                  </button>
                </div>

                {priyaOrders.length === 0 ? (
                  <div className="rounded-3xl bg-white border border-brand-border p-10 text-center shadow-card">
                    <div className="text-5xl mb-3">🎫</div>
                    <h2 className="font-heading font-bold text-xl text-brand-brown">
                      No orders yet today
                    </h2>
                    <p className="text-sm text-brand-brownMuted mt-1 mb-5">
                      Place your first order to get an instant skip-the-queue token!
                    </p>
                    <button
                      onClick={() => setStudentTab('home')}
                      className="px-6 py-3 rounded-2xl bg-brand-orange text-white font-heading font-bold text-sm"
                    >
                      Order Now
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {priyaOrders.map((order) => {
                      const isReady = order.status === 'Ready to Pick';
                      const isPicked = order.status === 'Picked Up';
                      return (
                        <div
                          key={order.id}
                          className={`rounded-3xl bg-white border p-5 shadow-card transition-all ${
                            isReady
                              ? 'border-emerald-400 ring-2 ring-emerald-500/20'
                              : 'border-brand-border'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-brand-border/70">
                            <div className="flex items-center gap-3">
                              <div
                                className={`px-3.5 py-2 rounded-2xl font-heading font-extrabold text-lg ${
                                  isReady
                                    ? 'bg-emerald-600 text-white'
                                    : isPicked
                                    ? 'bg-brand-creamDark text-brand-brownMuted'
                                    : 'bg-brand-orange text-white'
                                }`}
                              >
                                TOKEN #{order.token}
                              </div>
                              <div>
                                <div className="text-sm font-bold text-brand-brown">
                                  {order.counter} • Pickup: {order.pickupSlot}
                                </div>
                                <div className="text-xs text-brand-brownMuted">
                                  {order.createdAt} • {order.paymentMethod}
                                </div>
                              </div>
                            </div>

                            <span
                              className={`px-3 py-1 rounded-full text-xs font-bold ${
                                isReady
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isPicked
                                  ? 'bg-stone-100 text-stone-600'
                                  : order.status === 'Cooking'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-brand-orangeLight text-brand-orangeDark'
                              }`}
                            >
                              {isReady
                                ? '🔔 Ready to Pick'
                                : isPicked
                                ? '✓ Picked Up'
                                : order.status}
                            </span>
                          </div>

                          {/* Items summary */}
                          <div className="py-3 space-y-1.5">
                            {order.items.map((it, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between text-sm"
                              >
                                <div className="flex items-center gap-2">
                                  <VegBadge isVeg={it.isVeg} />
                                  <span className="font-medium text-brand-brown">
                                    {it.qty} × {it.name}
                                  </span>
                                </div>
                                <span className="text-brand-brownMuted font-medium">
                                  ₹{it.price * it.qty}
                                </span>
                              </div>
                            ))}
                            {order.note && (
                              <p className="text-xs text-brand-brownMuted bg-brand-cream px-3 py-1.5 rounded-xl mt-2">
                                Note: "{order.note}"
                              </p>
                            )}
                          </div>

                          {/* Progress Bar for active orders */}
                          {!isPicked && (
                            <div className="pt-2 pb-3">
                              <OrderProgressBar status={order.status} />
                            </div>
                          )}

                          {/* Footer Actions */}
                          <div className="pt-3 border-t border-brand-border/70 flex flex-wrap items-center justify-between gap-3">
                            <div className="font-heading font-bold text-base text-brand-brown">
                              Paid: ₹{order.total}
                            </div>
                            <div className="flex items-center gap-2">
                              {!isPicked && (
                                <button
                                  onClick={() => setActiveTokenOrderId(order.id)}
                                  className="px-4 py-2 rounded-xl bg-brand-orange text-white font-semibold text-xs sm:text-sm hover:bg-brand-orangeDark transition-colors"
                                >
                                  Show Token Screen
                                </button>
                              )}
                              <button
                                onClick={() => handleReorder(order)}
                                className="px-4 py-2 rounded-xl bg-brand-creamDark text-brand-brown font-semibold text-xs sm:text-sm hover:bg-brand-border transition-colors"
                              >
                                Reorder
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* ================= CANTEEN OWNER DASHBOARD (ADMIN VIEW) ================= */
          <div className="space-y-6 animate-slide-up">
            {/* Admin Header */}
            <section className="rounded-3xl bg-brand-brown text-white p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold bg-white/15 px-3 py-1 rounded-full mb-2 text-brand-orangeLight">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>LIVE KITCHEN CONSOLE</span>
                </div>
                <h1 className="font-heading font-extrabold text-2xl sm:text-3xl">
                  Canteen Owner Dashboard
                </h1>
                <p className="text-sm text-white/75 mt-1">
                  Manage incoming student tokens, update prep status, and notify students instantly.
                </p>
              </div>
              <div className="flex items-center gap-2.5 self-start sm:self-center">
                <button
                  onClick={resetDemo}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors border border-white/15"
                >
                  ↺ Reset Demo
                </button>
              </div>
            </section>

            {/* KPI Summary Cards */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card">
                <div className="text-xs font-semibold text-brand-brownMuted uppercase tracking-wider">
                  Total Orders Today
                </div>
                <div className="font-heading font-extrabold text-3xl text-brand-brown mt-2">
                  {ownerStats.totalOrdersToday}
                </div>
                <div className="text-xs text-emerald-600 font-semibold mt-1">
                  ↑ Live campus feed
                </div>
              </div>

              <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card">
                <div className="text-xs font-semibold text-brand-brownMuted uppercase tracking-wider">
                  Total Revenue
                </div>
                <div className="font-heading font-extrabold text-3xl text-brand-orange mt-2">
                  ₹{ownerStats.totalRevenue}
                </div>
                <div className="text-xs text-brand-brownMuted mt-1">
                  UPI & Counter combined
                </div>
              </div>

              <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card">
                <div className="text-xs font-semibold text-brand-brownMuted uppercase tracking-wider">
                  In Kitchen Queue
                </div>
                <div className="font-heading font-extrabold text-3xl text-amber-600 mt-2">
                  {ownerStats.activeCount}
                </div>
                <div className="text-xs text-brand-brownMuted mt-1">
                  Ordered or Cooking
                </div>
              </div>

              <div className="rounded-3xl bg-white border border-brand-border p-5 shadow-card">
                <div className="text-xs font-semibold text-brand-brownMuted uppercase tracking-wider">
                  Ready for Pickup
                </div>
                <div className="font-heading font-extrabold text-3xl text-emerald-600 mt-2">
                  {ownerStats.readyCount}
                </div>
                <div className="text-xs text-brand-brownMuted mt-1">
                  Awaiting student collection
                </div>
              </div>
            </section>

            {/* Owner Filter Pills */}
            <section className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {[
                { id: 'All', label: 'All Orders' },
                { id: 'Active', label: 'Incoming & Cooking' },
                { id: 'Ready to Pick', label: 'Ready to Pick' },
                { id: 'Picked Up', label: 'Picked Up' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setOwnerFilter(f.id)}
                  className={`px-4 py-2 rounded-2xl text-sm font-semibold whitespace-nowrap border transition-all ${
                    ownerFilter === f.id
                      ? 'bg-brand-orange text-white border-brand-orange shadow-sm'
                      : 'bg-white text-brand-brown border-brand-border hover:border-brand-orange/40'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </section>

            {/* Incoming Orders List */}
            <section className="space-y-4">
              {filteredOwnerOrders.length === 0 ? (
                <div className="rounded-3xl bg-white border border-brand-border p-10 text-center shadow-card">
                  <p className="font-heading font-bold text-lg text-brand-brown">
                    No orders in this filter
                  </p>
                </div>
              ) : (
                filteredOwnerOrders.map((order) => {
                  const isOrdered = order.status === 'Ordered';
                  const isCooking = order.status === 'Cooking';
                  const isReady = order.status === 'Ready to Pick';
                  const isPicked = order.status === 'Picked Up';

                  return (
                    <div
                      key={order.id}
                      className={`rounded-3xl bg-white border p-5 shadow-card transition-all ${
                        isOrdered
                          ? 'border-brand-orange/60 ring-2 ring-brand-orange/10'
                          : isReady
                          ? 'border-emerald-400'
                          : 'border-brand-border'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        {/* Left: Token + Student + Items */}
                        <div className="space-y-3 flex-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="px-3.5 py-1.5 rounded-xl bg-brand-brown text-white font-heading font-extrabold text-base">
                              TOKEN #{order.token}
                            </span>
                            <span className="font-heading font-bold text-base text-brand-brown">
                              {order.studentName}
                            </span>
                            <span className="text-xs px-2.5 py-1 rounded-full bg-brand-creamDark text-brand-brownMuted font-semibold">
                              ⏰ {order.pickupSlot}
                            </span>
                            <span
                              className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                                order.paymentStatus === 'Paid'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {order.paymentMethod}
                            </span>
                            <span className="text-xs text-brand-brownMuted">
                              • {order.createdAt}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {order.items.map((it, i) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-cream border border-brand-border text-sm font-semibold text-brand-brown"
                              >
                                <VegBadge isVeg={it.isVeg} />
                                <span>
                                  {it.qty} × {it.name}
                                </span>
                              </span>
                            ))}
                          </div>

                          {order.note && (
                            <div className="inline-block text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
                              📝 Note: {order.note}
                            </div>
                          )}
                        </div>

                        {/* Right: Price + Status + Action Buttons */}
                        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-brand-border/70">
                          <div className="flex items-center gap-3">
                            <span className="font-heading font-extrabold text-xl text-brand-brown">
                              ₹{order.total}
                            </span>
                            <span
                              className={`px-3 py-1 rounded-full text-xs font-bold ${
                                isReady
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isPicked
                                  ? 'bg-stone-100 text-stone-600'
                                  : isCooking
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-brand-orangeLight text-brand-orangeDark'
                              }`}
                            >
                              {order.status}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {isOrdered && (
                              <button
                                onClick={() => updateOrderStatus(order.id, 'Cooking')}
                                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs sm:text-sm transition-colors"
                              >
                                🔥 Start Cooking
                              </button>
                            )}
                            {(isOrdered || isCooking) && (
                              <button
                                onClick={() => updateOrderStatus(order.id, 'Ready to Pick')}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-heading font-bold text-xs sm:text-sm shadow-sm transition-colors"
                              >
                                ✓ Mark as Ready
                              </button>
                            )}
                            {isReady && (
                              <button
                                onClick={() => updateOrderStatus(order.id, 'Picked Up')}
                                className="px-4 py-2 rounded-xl bg-brand-brown hover:bg-brand-brown/90 text-white font-semibold text-xs sm:text-sm transition-colors"
                              >
                                Complete Pickup
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </div>
        )}
      </main>

      {/* Sticky Floating Bottom Cart Bar (Student Home) */}
      {mode === 'student' && studentTab === 'home' && cartItemCount > 0 && (
        <div className="fixed bottom-20 md:bottom-6 left-4 right-4 z-30 max-w-2xl mx-auto animate-slide-up">
          <button
            onClick={() => setStudentTab('cart')}
            className="w-full rounded-2xl bg-brand-orange hover:bg-brand-orangeDark text-white px-5 py-3.5 shadow-float flex items-center justify-between transition-all active:scale-[0.99]"
          >
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-heading font-bold text-sm">
                {cartItemCount}
              </span>
              <div className="text-left">
                <div className="font-heading font-bold text-sm sm:text-base leading-tight">
                  ₹{cartTotal} • {cartItemCount} {cartItemCount === 1 ? 'Item' : 'Items'}
                </div>
                <div className="text-[11px] text-white/90">
                  Ready to skip the queue
                </div>
              </div>
            </div>
            <div className="font-heading font-bold text-sm sm:text-base flex items-center gap-1.5">
              <span>View Cart</span>
              <span>→</span>
            </div>
          </button>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (Student View) */}
      {mode === 'student' && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-brand-border px-4 py-2 flex items-center justify-around">
          {[
            { id: 'home', label: 'Menu', icon: '🍽️' },
            { id: 'cart', label: 'Cart', icon: '🛒', badge: cartItemCount },
            {
              id: 'orders',
              label: 'My Orders',
              icon: '🎫',
              badge: unreadReadyCount,
              badgeGreen: true,
            },
          ].map((tab) => {
            const active = studentTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setStudentTab(tab.id);
                  if (tab.id === 'orders') markNotificationsRead();
                }}
                className={`relative flex flex-col items-center gap-0.5 px-4 py-1 rounded-xl transition-colors ${
                  active ? 'text-brand-orange font-bold' : 'text-brand-brownMuted font-medium'
                }`}
              >
                <span className="text-xl leading-none">{tab.icon}</span>
                <span className="text-[11px]">{tab.label}</span>
                {tab.badge > 0 && (
                  <span
                    className={`absolute top-0 right-2 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-bold flex items-center justify-center ${
                      tab.badgeGreen ? 'bg-emerald-500' : 'bg-brand-orange'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* ================= FOOD DETAIL MODAL ================= */}
      {selectedFood && (
        <div
          onClick={() => setSelectedFood(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl animate-slide-up"
          >
            <div className="relative h-60 bg-brand-creamDark">
              <img
                src={selectedFood.image}
                alt={selectedFood.name}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = FALLBACK_FOOD_IMG;
                }}
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setSelectedFood(null)}
                className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 text-brand-brown font-bold shadow flex items-center justify-center hover:bg-white"
              >
                ✕
              </button>
              <span className="absolute bottom-3 left-4 px-3 py-1 rounded-full bg-brand-cream/95 text-brand-brown text-xs font-bold shadow">
                ⏱ {selectedFood.prepTime}
              </span>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <VegBadge isVeg={selectedFood.isVeg} size="lg" />
                    <span className="text-xs font-semibold text-brand-orange uppercase tracking-wide">
                      {selectedFood.category}
                    </span>
                  </div>
                  <h2 className="font-heading font-extrabold text-2xl text-brand-brown mt-1">
                    {selectedFood.name}
                  </h2>
                </div>
                <div className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-brand-brown flex items-center gap-1">
                  <span className="text-amber-500">★</span>
                  <span>{selectedFood.rating}</span>
                </div>
              </div>

              <p className="text-sm text-brand-brownMuted leading-relaxed">
                {selectedFood.description}
              </p>

              <div className="pt-3 border-t border-brand-border flex items-center justify-between">
                <div className="font-heading font-extrabold text-2xl text-brand-brown">
                  ₹{selectedFood.price}
                </div>
                <button
                  onClick={() => {
                    addToCart(selectedFood);
                    setSelectedFood(null);
                    showToast(`Added ${selectedFood.name} to cart!`, 'success');
                  }}
                  className="px-6 py-3 rounded-2xl bg-brand-orange hover:bg-brand-orangeDark text-white font-heading font-bold text-sm shadow-md shadow-brand-orange/25 transition-all"
                >
                  Add to Cart • ₹{selectedFood.price}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= BIG TOKEN SCREEN MODAL ================= */}
      {activeTokenOrder && (
        <div className="fixed inset-0 z-50 bg-brand-brown/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-brand-cream rounded-[32px] border border-brand-border shadow-2xl overflow-hidden animate-token-pop my-auto">
            {/* Top Celebratory Gradient Banner */}
            <div
              className={`px-6 pt-8 pb-7 text-center text-white relative ${
                activeTokenOrder.status === 'Ready to Pick'
                  ? 'bg-gradient-to-br from-emerald-500 to-emerald-700'
                  : 'bg-gradient-to-br from-brand-orange to-brand-orangeDark'
              }`}
            >
              <button
                onClick={() => setActiveTokenOrderId(null)}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>

              <p className="text-xs font-bold uppercase tracking-widest opacity-90 mb-3">
                {activeTokenOrder.status === 'Ready to Pick'
                  ? '🎉 Order Ready for Pickup!'
                  : 'Order Confirmed • Skip The Queue'}
              </p>

              {/* Big Animated Token Badge */}
              <div className="inline-flex flex-col items-center justify-center bg-white text-brand-brown rounded-3xl px-8 py-5 shadow-xl animate-pulse-ring">
                <span className="text-[11px] font-bold uppercase tracking-widest text-brand-brownMuted">
                  Your Canteen Token
                </span>
                <span className="font-heading font-extrabold text-4xl sm:text-5xl text-brand-orange tracking-tight mt-0.5">
                  TOKEN #{activeTokenOrder.token}
                </span>
              </div>

              <h2 className="font-heading font-bold text-lg sm:text-xl mt-5 leading-snug">
                {activeTokenOrder.status === 'Ready to Pick'
                  ? `Collect now at ${activeTokenOrder.counter}!`
                  : getPreparingSummary(activeTokenOrder.items)}
              </h2>
            </div>

            {/* Progress & Details Body */}
            <div className="p-6 space-y-5 bg-white">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-brand-brownMuted mb-2">
                  <span>Live Kitchen Status</span>
                  <span>{activeTokenOrder.counter}</span>
                </div>
                <OrderProgressBar status={activeTokenOrder.status} />
              </div>

              <div className="rounded-2xl bg-brand-cream border border-brand-border p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-brand-brownMuted">Pick-up Slot</span>
                  <span className="font-bold text-brand-brown">
                    {activeTokenOrder.pickupSlot}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-brownMuted">Payment</span>
                  <span className="font-bold text-brand-brown">
                    {activeTokenOrder.paymentMethod} (₹{activeTokenOrder.total})
                  </span>
                </div>
                <div className="border-t border-brand-border pt-2">
                  <div className="text-xs font-semibold text-brand-brownMuted mb-1">
                    Items Ordered
                  </div>
                  {activeTokenOrder.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-xs font-medium text-brand-brown">
                      <span>
                        {it.qty} × {it.name}
                      </span>
                      <span>₹{it.price * it.qty}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  onClick={() => {
                    setActiveTokenOrderId(null);
                    setStudentTab('orders');
                  }}
                  className="flex-1 py-3 rounded-2xl bg-brand-orange hover:bg-brand-orangeDark text-white font-heading font-bold text-sm transition-colors"
                >
                  Track in My Orders
                </button>
                <button
                  onClick={() => {
                    setActiveTokenOrderId(null);
                    setMode('owner');
                  }}
                  className="py-3 px-4 rounded-2xl bg-brand-creamDark hover:bg-brand-border text-brand-brown font-semibold text-xs sm:text-sm transition-colors"
                >
                  👨‍🍳 Owner View
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
