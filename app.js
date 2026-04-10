// ============================================================
// LocalStorage-based persistent database
// ============================================================
const DB = {
    /** Read the entire users store (object keyed by username) */
    getUsers() {
        try {
            return JSON.parse(localStorage.getItem('skillswap_users') || '{}');
        } catch { return {}; }
    },

    /** Persist the users store */
    saveUsers(users) {
        localStorage.setItem('skillswap_users', JSON.stringify(users));
    },

    /** Get the currently-signed-in user record (or null) */
    getCurrentUser() {
        const username = localStorage.getItem('skillswap_session');
        if (!username) return null;
        const users = this.getUsers();
        return users[username] || null;
    },

    /** Store session token (just the username for simplicity) */
    setSession(username) {
        localStorage.setItem('skillswap_session', username);
    },

    /** Clear session (logout) */
    clearSession() {
        localStorage.removeItem('skillswap_session');
    },

    /** Simple (reversible) hash — good enough for a local/demo app */
    hashPassword(password) {
        // btoa(password + salt) gives a consistent encoded string
        return btoa(unescape(encodeURIComponent('skillswap_salt_' + password)));
    },

    /**
     * Register a new user.
     * Returns { ok: true, user } or { ok: false, error: string }
     */
    register(username, password, fullName) {
        const users = this.getUsers();
        if (users[username]) {
            return { ok: false, error: 'Username already taken. Please choose another.' };
        }
        const user = {
            username,
            passwordHash: this.hashPassword(password),
            fullName: fullName || username,
            credits: 10,
            creditsEarned: 10,
            creditsSpent: 0,
            joinedAt: new Date().toISOString()
        };
        users[username] = user;
        this.saveUsers(users);
        return { ok: true, user };
    },

    /**
     * Attempt login.
     * Returns { ok: true, user } or { ok: false, error: string }
     */
    login(username, password) {
        const users = this.getUsers();
        const user = users[username];
        if (!user) {
            return { ok: false, error: "No account found with that username. Try signing up!" };
        }
        if (user.passwordHash !== this.hashPassword(password)) {
            return { ok: false, error: "Incorrect password. Please try again." };
        }
        return { ok: true, user };
    },

    /** Persist updated credits for the current user */
    updateUserCredits(username, credits, creditsEarned, creditsSpent) {
        const users = this.getUsers();
        if (users[username]) {
            users[username].credits = credits;
            users[username].creditsEarned = creditsEarned;
            users[username].creditsSpent = creditsSpent;
            this.saveUsers(users);
        }
    }
};


// ============================================================
// In-memory session data (resets on page reload, non-critical)
// ============================================================
const SKILLS = [
    { id: 1, title: 'Figma prototyping', category: 'Design', user: 'Riya', college: 'NSIT Delhi', rating: 4.9, reviews: 14, duration: '15 min' },
    { id: 2, title: 'React Hooks basics', category: 'Tech', user: 'Karan', college: '2nd year CSE', rating: 4.2, reviews: 8, duration: '15 min' },
    { id: 3, title: 'Cricket bat repair', category: 'Sports', user: 'Dev', college: 'NIT Trichy', rating: 5.0, reviews: 3, duration: '15 min' },
    { id: 4, title: 'Guitar chord basics', category: 'Music', user: 'Sahil', college: 'IIT Bombay', rating: 4.4, reviews: 7, duration: '15 min' },
    { id: 5, title: 'Video editing tips', category: 'Media', user: 'Meera', college: '3rd year Design', rating: 5.0, reviews: 12, duration: '15 min' }
];

const MOCK_DB = {
  requests: {
    "r1": { id: "r1", fromUser: "Karan Singh", skillWanted: "CSS Flexbox", status: "pending", time: "Pending approval" },
    "r2": { id: "r2", fromUser: "Dev Sharma", skillWanted: "Figma Prototyping", status: "pending", time: "Pending approval" }
  },
  bookings: {
    "b1": { id: "b1", skill: "Figma Prototyping", withUser: "Riya", status: "upcoming", type: "learned", time: "Today, 11:30 AM" },
    "c1": { id: "c1", skill: "Python Basics", withUser: "Aisha", status: "completed", type: "taught", time: "Yesterday" },
    "c2": { id: "c2", skill: "Video Editing", withUser: "Rahul", status: "completed", type: "learned", time: "Last Monday" }
  },
  messages: {
    "chat_b1": [
      { senderId: "Riya", text: "Hey! Ready to learn Figma transitions? Share your screen when ready 👋", timestamp: "11:40 AM" },
      { senderId: "me", text: "Yes! My screen is shared now. I have 3 frames set up.", timestamp: "11:41 AM" },
      { senderId: "Riya", text: "Perfect! Click the frame, go to Prototype tab on the right panel...", timestamp: "11:41 AM" },
      { senderId: "me", text: "Got it! I see the blue connector now.", timestamp: "11:42 AM" },
      { senderId: "Riya", text: "Drag it to the next frame. Pick \"Smart animate\" — that's the magic 🪄", timestamp: "11:42 AM" },
      { senderId: "me", text: "Whoa that looks amazing!! Thank you!!", timestamp: "11:43 AM" }
    ]
  }
};



const stateManager = {
    activeScreen: 'onboarding',
    historyStack: [],
    activeSkill: null,
    chatTimer: null,
    activeChatBookingId: null,
    isAuthenticated: false,
    currentUser: null,        // holds the user object from DB
    authMode: 'login',        // 'login' | 'signup'
    bookingDate: 'Tue 8',
    bookingTime: '11:30 AM',

    init() {
        console.log("SkillSwap App Initialized");
        this.renderTrending();
        this.renderExplore();
        this.renderBookings();
        this.setupEventListeners();

        // Check for an existing session (persistent login)
        const savedUser = DB.getCurrentUser();
        if (savedUser) {
            console.log(`Restoring session for: ${savedUser.username}`);
            this.currentUser = savedUser;
            this.isAuthenticated = true;
            this.updateHomeUI();
            this.updateCreditsUI();
            this.show('home');
        } else {
            this.show('onboarding');
        }
    },

    // ----------------------------------------------------------
    // Auth helpers
    // ----------------------------------------------------------

    /** Show error on the auth form */
    showAuthError(msg) {
        const el = document.getElementById('auth-error');
        if (el) {
            el.textContent = msg;
            el.style.display = 'block';
        }
    },

    hideAuthError() {
        const el = document.getElementById('auth-error');
        if (el) el.style.display = 'none';
    },

    /** Toggle between Login and Sign-up form state */
    toggleAuthMode() {
        this.authMode = this.authMode === 'login' ? 'signup' : 'login';
        this.hideAuthError();

        const isSignup = this.authMode === 'signup';

        document.getElementById('auth-title').textContent = isSignup ? 'Create account' : 'Welcome back';
        document.getElementById('auth-subtitle').textContent = isSignup
            ? 'Join SkillSwap — learn and teach for free'
            : 'Log in to continue to SkillSwap';
        document.getElementById('auth-submit-btn').textContent = isSignup ? 'Sign up' : 'Log in';
        document.getElementById('auth-toggle-label').textContent = isSignup
            ? 'Already have an account? '
            : 'Not an existing user? ';
        document.getElementById('auth-toggle-btn').textContent = isSignup ? 'Log in' : 'Sign up';

        // Show/hide signup-only fields
        document.getElementById('signup-name-field').style.display = isSignup ? 'block' : 'none';
        document.getElementById('signup-confirm-field').style.display = isSignup ? 'block' : 'none';

        // Clear inputs
        ['auth-username', 'auth-password', 'auth-name', 'auth-confirm-password'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
    },

    /** Called by the submit button — routes to login or signup */
    handleAuthSubmit() {
        this.hideAuthError();

        const username = (document.getElementById('auth-username').value || '').trim();
        const password = (document.getElementById('auth-password').value || '').trim();

        if (!username) { this.showAuthError('Please enter a username.'); return; }
        if (!password) { this.showAuthError('Please enter a password.'); return; }

        if (this.authMode === 'signup') {
            const fullName = (document.getElementById('auth-name').value || '').trim();
            const confirm = (document.getElementById('auth-confirm-password').value || '').trim();

            if (!fullName) { this.showAuthError('Please enter your full name.'); return; }
            if (password !== confirm) { this.showAuthError('Passwords do not match.'); return; }
            if (password.length < 6) { this.showAuthError('Password must be at least 6 characters.'); return; }

            const result = DB.register(username, password, fullName);
            if (!result.ok) { this.showAuthError(result.error); return; }

            // Auto-login after successful signup
            this.currentUser = result.user;
        } else {
            const result = DB.login(username, password);
            if (!result.ok) { this.showAuthError(result.error); return; }
            this.currentUser = result.user;
        }

        // Persist session
        DB.setSession(this.currentUser.username);
        this.isAuthenticated = true;

        // Update home screen with real user name
        this.updateHomeUI();
        this.updateCreditsUI();
        this.show('home');
    },

    /** Logout: clear session and go back to login */
    logout() {
        DB.clearSession();
        this.isAuthenticated = false;
        this.currentUser = null;
        this.authMode = 'login';
        // Reset toggle UI back to login state
        ['auth-username', 'auth-password', 'auth-name', 'auth-confirm-password'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        document.getElementById('signup-name-field').style.display = 'none';
        document.getElementById('signup-confirm-field').style.display = 'none';
        document.getElementById('auth-title').textContent = 'Welcome back';
        document.getElementById('auth-subtitle').textContent = 'Log in to continue to SkillSwap';
        document.getElementById('auth-submit-btn').textContent = 'Log in';
        document.getElementById('auth-toggle-label').textContent = 'Not an existing user? ';
        document.getElementById('auth-toggle-btn').textContent = 'Sign up';
        this.hideAuthError();
        this.show('onboarding');
    },

    /** Update home screen greeting with real user data */
    updateHomeUI() {
        if (!this.currentUser) return;
        const firstName = (this.currentUser.fullName || this.currentUser.username).split(' ')[0];
        const greetingEl = document.querySelector('#screen-home h2.title-large');
        if (greetingEl) {
            greetingEl.childNodes[0].textContent = `Hey, ${firstName} 👋 `;
        }
        // Also update profile screen name
        const profileName = document.querySelector('#screen-profile h2');
        if (profileName) profileName.textContent = this.currentUser.fullName || this.currentUser.username;
        // Update profile avatar initial
        document.querySelectorAll('#screen-profile [data-avatar-init]').forEach(el => {
            el.textContent = (this.currentUser.fullName || this.currentUser.username).charAt(0).toUpperCase();
        });
    },

    /** Sync credit badges / counters in home + profile */
    updateCreditsUI() {
        const user = this.currentUser;
        if (!user) return;
        const badge = document.getElementById('user-credits-badge');
        const display = document.getElementById('user-credits-display');
        const profileDisplay = document.getElementById('profile-credits-display');
        const balance = document.getElementById('profile-credits-balance');
        const earned = document.getElementById('profile-credits-earned');
        const spent = document.getElementById('profile-credits-spent');

        if (badge) badge.innerText = `${user.credits} Credits`;
        if (display) display.innerText = user.credits;
        if (profileDisplay) profileDisplay.innerText = user.credits;
        if (balance) balance.innerText = user.credits;
        if (earned) earned.innerText = user.creditsEarned;
        if (spent) spent.innerText = user.creditsSpent;
    },

    selectDate(element, value) {
        this.bookingDate = value;
        const container = document.getElementById('booking-date-container');
        if (container) {
            container.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
        }
        element.classList.add('active');
    },

    selectTime(element, value) {
        if (element.style.opacity === '0.4' || element.style.opacity === 0.4) return;
        this.bookingTime = value;
        const container = document.getElementById('booking-time-container');
        if (container) {
            container.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
        }
        element.classList.add('active');
    },

    show(screenId, isBack = false) {
        console.log(`Navigating to: ${screenId}`);
        
        // Global Authentication Guard
        if (!this.isAuthenticated && screenId !== 'onboarding') {
            console.warn("Unauthenticated access detected. Redirecting to login route.");
            screenId = 'onboarding'; // Force override
        }
        
        if (!isBack && this.activeScreen && this.activeScreen !== screenId) {
            // Do not record history for bottom navigation tabs to avoid infinite loops,
            // except if we are deep linking from a detail view
            const rootScreens = ['home', 'explore', 'bookings', 'profile'];
            if (rootScreens.includes(screenId)) {
                this.historyStack = []; // clear history when jumping to root tabs
            } else {
                this.historyStack.push(this.activeScreen);
            }
        }

        // Hide all screens
        document.querySelectorAll('.screen').forEach(s => {
            s.classList.remove('active');
        });

        // Show target screen
        const target = document.getElementById(`screen-${screenId}`);
        if (target) {
            target.classList.add('active');
            this.activeScreen = screenId;
        }

        // Update Nav visibility
        const nav = document.getElementById('app-nav');
        if (nav) {
            const noNavScreens = ['onboarding', 'chat', 'rating'];
            if (noNavScreens.includes(screenId)) {
                nav.style.display = 'none';
            } else {
                nav.style.display = 'flex';
                this.updateNavIcons(screenId);
            }
        }

        // Auto-scroll to top
        if (target) target.scrollTop = 0;
    },

    goBack() {
        if (this.historyStack.length > 0) {
            const previousScreen = this.historyStack.pop();
            this.show(previousScreen, true);
        } else {
            this.show('home', true);
        }
    },

    setupEventListeners() {
        const searchInput = document.getElementById('skill-search');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                const query = e.target.value.toLowerCase();
                const filtered = SKILLS.filter(skill => 
                    skill.title.toLowerCase().includes(query) || 
                    skill.category.toLowerCase().includes(query) ||
                    skill.user.toLowerCase().includes(query)
                );
                this.renderExplore(filtered);
            });
        }
    },

    updateNavIcons(screenId) {
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.remove('active');
            if (item.getAttribute('onclick').includes(`'${screenId}'`)) {
                item.classList.add('active');
            }
        });
    },

    renderTrending() {
        const list = document.getElementById('trending-skill-list');
        if (!list) return;

        const trending = SKILLS.slice(0, 2);
        list.innerHTML = trending.map(skill => this.createSkillCard(skill, 'horizontal')).join('');
    },

    renderExplore(filteredSkills = SKILLS) {
        const list = document.getElementById('explore-skill-list');
        if (!list) return;

        list.innerHTML = filteredSkills.map(skill => this.createSkillCard(skill, 'vertical')).join('');
    },

    activeBookingTab: 'requests',

    switchBookingTab(tab) {
        this.activeBookingTab = tab;
        // Update chips UI
        ['requests', 'upcoming', 'completed'].forEach(t => {
            const chip = document.getElementById(`tab-chip-${t}`);
            const content = document.getElementById(`tab-content-${t}`);
            if (chip) chip.className = t === tab ? 'chip active' : 'chip';
            if (content) content.style.display = t === tab ? 'block' : 'none';
        });
        
        if (tab === 'requests') this.renderRequests();
        if (tab === 'upcoming') this.renderUpcoming();
        if (tab === 'completed') this.renderCompleted();
    },

    renderBookings() {
        this.switchBookingTab(this.activeBookingTab || 'requests');
    },

    renderRequests() {
        const list = document.getElementById('tab-content-requests');
        if (!list) return;

        const requests = Object.values(MOCK_DB.requests).filter(r => r.status === 'pending');
        if (requests.length === 0) {
            list.innerHTML = `<p style="text-align:center; color:var(--text-muted); margin-top:40px;">No pending requests.</p>`;
            return;
        }

        list.innerHTML = requests.map(r => `
            <div class="card fade-up" style="margin-bottom: 12px; padding: 16px;">
                <div style="display: flex; align-items: center; gap: 15px;">
                    <div style="width: 44px; height: 44px; background: #FEF3C7; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-weight: 700; color: #D97706;">${r.fromUser.charAt(0)}</div>
                    <div style="flex-grow: 1;">
                        <p style="font-weight: 700; font-size: 1rem;">${r.fromUser}</p>
                        <p style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 6px;">Wants help with <b>${r.skillWanted}</b></p>
                    </div>
                </div>
                <div style="display: flex; gap: 8px; margin-top: 12px;">
                    <button class="btn-primary" style="flex: 1; padding: 8px; font-size: 0.8rem; background: var(--success); color: white;" onclick="stateManager.acceptRequest('${r.id}')">Accept</button>
                    <button class="btn-secondary" style="flex: 1; padding: 8px; font-size: 0.8rem; color: var(--danger); border: 1px solid var(--danger);" onclick="stateManager.rejectRequest('${r.id}')">Reject</button>
                </div>
            </div>
        `).join('');
    },

    renderUpcoming() {
        const list = document.getElementById('tab-content-upcoming');
        if (!list) return;

        const bookings = Object.values(MOCK_DB.bookings).filter(b => b.status === "upcoming");
        if (bookings.length === 0) {
            list.innerHTML = `<p style="text-align:center; color:var(--text-muted); margin-top:40px;">No upcoming sessions.</p>`;
            return;
        }

        list.innerHTML = bookings.map(b => `
            <div class="card fade-up" style="display: flex; align-items: center; gap: 15px; cursor: pointer; margin-bottom:12px;" onclick="stateManager.openChat('${b.id}')">
                <div style="width: 44px; height: 44px; background: var(--primary-bg); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-weight: 700; color: var(--primary);">${b.withUser.charAt(0)}</div>
                <div style="flex-grow: 1;">
                    <p style="font-weight: 700; font-size: 1rem;">${b.skill}</p>
                    <p style="font-size: 0.8rem; color: var(--text-muted);">with ${b.withUser} · ${b.time}</p>
                </div>
                <div class="chip" style="background: #E0E7FF; color: var(--primary); border: none; font-size: 0.65rem; padding: 4px 8px;">Join</div>
            </div>
        `).join('');
    },

    renderCompleted() {
        const list = document.getElementById('tab-content-completed');
        if (!list) return;

        const bookings = Object.values(MOCK_DB.bookings).filter(b => b.status === "completed");
        if (bookings.length === 0) {
            list.innerHTML = `<p style="text-align:center; color:var(--text-muted); margin-top:40px;">No completed sessions yet.</p>`;
            return;
        }

        list.innerHTML = bookings.map(b => {
            const isTaught = b.type === "taught";
            const typeText = isTaught ? `<span style="color:#10B981;">Taught (+1 Credit)</span>` : `<span style="color:#EF4444;">Learned (-1 Credit)</span>`;
            return `
            <div class="card fade-up" style="display: flex; align-items: center; gap: 15px; margin-bottom:12px; opacity: 0.8;">
                <div style="width: 44px; height: 44px; background: #eee; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-weight: 700; color: #555;">${b.withUser.charAt(0)}</div>
                <div style="flex-grow: 1;">
                    <p style="font-weight: 700; font-size: 1rem;">${b.skill}</p>
                    <p style="font-size: 0.8rem; color: var(--text-muted);">with ${b.withUser}</p>
                    <p style="font-size: 0.75rem; font-weight: 600; margin-top: 4px;">${typeText}</p>
                </div>
            </div>
        `;
        }).join('');
    },

    acceptRequest(id) {
        const req = MOCK_DB.requests[id];
        if (!req) return;

        // Map to bookings
        const newBookingId = 'b' + (Object.keys(MOCK_DB.bookings).length + 1);
        MOCK_DB.bookings[newBookingId] = {
            id: newBookingId,
            skill: req.skillWanted,
            withUser: req.fromUser,
            status: "upcoming",
            time: "Scheduled",
            type: "taught"
        };

        req.status = 'accepted';
        this.switchBookingTab('upcoming');
    },


    rejectRequest(id) {
        if (MOCK_DB.requests[id]) {
            MOCK_DB.requests[id].status = 'rejected';
            this.renderRequests(); // Rerender directly
        }
    },

    filterByCategory(category, chipElement) {
        console.log(`Filtering by: ${category}`);

        // Update active chip UI
        document.querySelectorAll('#screen-explore .chip').forEach(c => c.classList.remove('active'));
        chipElement.classList.add('active');

        // Filter data
        if (category === 'All') {
            this.renderExplore(SKILLS);
        } else {
            const filtered = SKILLS.filter(s => s.category === category);
            this.renderExplore(filtered);
        }
    },

    createSkillCard(skill, variant) {
        const initial = skill.user.charAt(0);
        return `
            <div class="card fade-up" style="display: flex; align-items: center; gap: 15px; cursor: pointer;" onclick="stateManager.openDetail(${skill.id})">
                <div style="width: 44px; height: 44px; background: #F1F5F9; border-radius: var(--radius-full); display: flex; align-items: center; justify-content: center; font-weight: 700; color: var(--primary);">${initial}</div>
                <div style="flex-grow: 1;">
                    <p style="font-weight: 700; font-size: 0.95rem;">${skill.title}</p>
                    <p style="font-size: 0.75rem; color: var(--text-muted);">${skill.user} · ${skill.college}</p>
                    <div style="display: flex; gap: 8px; margin-top: 4px;">
                        <span class="chip" style="font-size: 0.65rem; padding: 2px 8px; border: none; background: #F1F5F9;">${skill.category}</span>
                        <span class="chip" style="font-size: 0.65rem; padding: 2px 8px; border: none; background: #F1F5F9;">${skill.duration}</span>
                    </div>
                </div>
                <button class="btn-secondary" style="font-size: 0.75rem; padding: 8px 16px;" onclick="event.stopPropagation(); stateManager.openDetail(${skill.id}); stateManager.openBookingForm();">Book</button>
            </div>
        `;
    },

    openDetail(id) {
        const skill = SKILLS.find(s => s.id === id);
        if (skill) {
            document.getElementById('detail-user-name').innerText = `${skill.user} Sharma`;
            document.getElementById('detail-skill-title').innerText = skill.title;
            this.activeSkill = skill;
            this.show('detail');
        }
    },

    openBookingForm() {
        if (!this.activeSkill) return;
        const skill = this.activeSkill;
        
        // Update DOM on booking screen
        document.getElementById('booking-skill-title').innerText = skill.title;
        document.getElementById('booking-skill-user').innerText = `with ${skill.user} Sharma`;
        document.getElementById('booking-skill-initial').innerText = skill.user.charAt(0);
        
        this.show('booking');
    },

    confirmBooking() {
        if (!this.activeSkill) return;

        const user = this.currentUser;
        if (!user || user.credits <= 0) {
            alert("You don't have enough credits to book a session! Complete a session to earn more.");
            return;
        }

        const skill = this.activeSkill;
        const newBookingId = 'b' + (Object.keys(MOCK_DB.bookings).length + 1);

        MOCK_DB.bookings[newBookingId] = {
            id: newBookingId,
            skill: skill.title,
            withUser: skill.user,
            status: "upcoming",
            type: "learned",
            time: `${this.bookingDate}, ${this.bookingTime}`
        };

        // Deduct 1 credit and persist
        user.credits -= 1;
        user.creditsSpent += 1;
        DB.updateUserCredits(user.username, user.credits, user.creditsEarned, user.creditsSpent);
        this.updateCreditsUI();

        this.renderBookings();
        this.switchBookingTab('upcoming');
        this.historyStack = [];
        this.show('bookings');
    },


    completeSession() {
        if (this.chatTimer) {
            clearInterval(this.chatTimer);
            this.chatTimer = null;
        }

        // Add 1 credit and persist
        const user = this.currentUser;
        if (user) {
            user.credits += 1;
            user.creditsEarned += 1;
            DB.updateUserCredits(user.username, user.credits, user.creditsEarned, user.creditsSpent);
            this.updateCreditsUI();
        }

        this.historyStack = [];
        this.show('home');
    },


    openChat(bookingId) {
        const booking = MOCK_DB.bookings[bookingId];
        if (!booking) return;
        
        this.activeChatBookingId = bookingId;

        // Ensure array exists
        const chatKey = `chat_${bookingId}`;
        if (!MOCK_DB.messages[chatKey]) {
            MOCK_DB.messages[chatKey] = [];
        }

        this.renderMessages();
        this.startChatTimer();
        this.show('chat');
    },
    
    renderMessages() {
        if (!this.activeChatBookingId) return;
        
        const messages = MOCK_DB.messages[`chat_${this.activeChatBookingId}`] || [];
        const chatContainer = document.getElementById('chat-messages');

        if (chatContainer) {
            chatContainer.innerHTML = messages.map(m => {
                const isMe = m.senderId === 'me';

                const timeHtml = `<div style="font-size: 0.65rem; opacity: 0.7; margin-top: 4px; text-align: right;">${m.timestamp}</div>`;
                return `<div class="chat-bubble ${isMe ? 'sent' : 'received'}">${m.text}${timeHtml}</div>`;
            }).join('');
            
            // Auto scroll to bottom
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }
    },

    sendMessage() {
        const input = document.getElementById('chat-input');
        if (!input || !input.value.trim() || !this.activeChatBookingId) return;

        const text = input.value.trim();
        input.value = '';

        const chatKey = `chat_${this.activeChatBookingId}`;
        const now = new Date();
        const timeString = now.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});

        // Push my message
        MOCK_DB.messages[chatKey].push({
            senderId: 'me',
            text: text,
            timestamp: timeString
        });

        
        this.renderMessages();

        // Simulate a reply for MVP peer-to-peer feel
        setTimeout(() => {
            const replies = ["That makes sense!", "Okay, got it.", "Can you explain that a bit more?", "Awesome!", "I can try that."];
            MOCK_DB.messages[chatKey].push({
                senderId: MOCK_DB.bookings[this.activeChatBookingId].withUser,
                text: replies[Math.floor(Math.random() * replies.length)],
                timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})
            });
            this.renderMessages();
        }, 1500);
    },

    startChatTimer() {
        if (this.chatTimer) clearInterval(this.chatTimer);
        
        let timeLeft = 15 * 60; // 15 mins
        const timerEl = document.getElementById('session-timer');
        
        // Initial text setup
        if (timerEl) timerEl.innerHTML = `<i class="fas fa-clock"></i> 15:00`;
        
        this.chatTimer = setInterval(() => {
            timeLeft--;
            if (timeLeft <= 0) {
                clearInterval(this.chatTimer);
                if (timerEl) timerEl.innerHTML = `<i class="fas fa-clock"></i> 00:00`;
                return;
            }
            
            const m = Math.floor(timeLeft / 60);
            const s = timeLeft % 60;
            if (timerEl) {
                timerEl.innerHTML = `<i class="fas fa-clock"></i> ${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
            }
        }, 1000);
    }
};



window.onload = () => stateManager.init();
window.stateManager = stateManager;
