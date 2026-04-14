import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getDatabase, ref, onValue, set, update, push, child } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyD0KJLba4t15dph7_VunpN_t3iqK33MeUE",
  authDomain: "jetski-time.firebaseapp.com",
  projectId: "jetski-time",
  storageBucket: "jetski-time.firebasestorage.app",
  messagingSenderId: "881920374507",
  appId: "1:881920374507:web:4a7fb24f164ab03588b0ae",
  databaseURL: "https://jetski-time-default-rtdb.asia-southeast1.firebasedatabase.app"
};

let app, db;
try {
    app = initializeApp(firebaseConfig);
    db = getDatabase(app);
} catch(e) {
    firebaseConfig.databaseURL = "https://jetski-time-default-rtdb.firebaseio.com";
    app = initializeApp(firebaseConfig);
    db = getDatabase(app);
}

// ======== STATE MANAGEMENT ========
let locations = [];
let jetskis = [];
let sessions = []; 
let advanceBookings = [];
let timerInterval = null;
let currentFilterLocId = 'all';
let currentRole = 'all'; // 'sales', 'ops', 'all'

// DOM Elements
const navBtns = document.querySelectorAll('.nav-btn');
const views = document.querySelectorAll('.view-section');
const globalFilterSelect = document.getElementById('global-location-filter');
const roleSelect = document.getElementById('role-selector'); // Sẽ thêm vào HTML

function initApp() {
    setupNavigation();
    setupFormAndFilters();
    
    // Set default dates
    const today = new Date();
    const elReportDate = document.getElementById('report-date');
    const elReportMonth = document.getElementById('report-month');
    if(elReportDate) elReportDate.value = today.toISOString().split('T')[0];
    if(elReportMonth) elReportMonth.value = today.toISOString().slice(0,7);
    
    // Khởi tạo kết nối Realtime
    listenToFirebase();
    
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(timerLoop, 1000);
}

// ======== REALTIME FIREBASE LISTENERS ========
function listenToFirebase() {
    // Lắng nghe từng node riêng biệt để tránh Render thừa và mất dữ liệu
    const dbRef = ref(db, 'waterworld');
    
    onValue(dbRef, (snapshot) => {
        const data = snapshot.val();
        if (data) {
            // Chuyển đổi Object Firebase thành Array (với ID là key)
            locations = data.locations ? Object.entries(data.locations).map(([id, val]) => ({...val, id})) : [];
            jetskis = data.jetskis ? Object.entries(data.jetskis).map(([id, val]) => ({...val, id})) : [];
            advanceBookings = data.advanceBookings ? Object.entries(data.advanceBookings).map(([id, val]) => ({...val, id})) : [];
            
            // Sessions thì lấy theo ngày/tháng để tránh tải quá nặng trong tương lai
            // Hiện tại lấy toàn bộ cho đơn giản
            sessions = data.sessions ? Object.values(data.sessions) : [];
            
            renderAll();
        } else {
            // Khởi tạo dữ liệu mẫu nếu DB trống
            seedDatabase();
        }
    });
}

function seedDatabase() {
    console.log("Database empty. Seeding...");
    const initialLocations = {
        'loc_1': { name: 'Bãi Sao - Phú Quốc' },
        'loc_2': { name: 'Hòn Thơm' }
    };
    set(ref(db, 'waterworld/locations'), initialLocations);
}

// ======== GRANULAR UPDATES (CHÌA KHÓA CỦA REAL-TIME) ========

window.updateJetskiStatus = function(id, statusData) {
    const updates = {};
    for (const [key, value] of Object.entries(statusData)) {
        updates[`/waterworld/jetskis/${id}/${key}`] = value;
    }
    update(ref(db), updates)
        .then(() => showToast('Đã cập nhật trạng thái xe'))
        .catch(err => console.error(err));
};

window.addBooking = function(bookingData) {
    const newBookingRef = push(child(ref(db), 'waterworld/advanceBookings'));
    set(newBookingRef, bookingData)
        .then(() => showToast('Đã tạo lịch đặt mới'))
        .catch(err => console.error(err));
};

window.updateBookingStatus = function(id, status) {
    update(ref(db, `waterworld/advanceBookings/${id}`), { status: status })
        .then(() => showToast('Đã cập nhật lịch đặt'))
        .catch(err => console.error(err));
};

window.addSession = function(sessionData) {
    const newSessionRef = push(child(ref(db), 'waterworld/sessions'));
    set(newSessionRef, sessionData);
};

// ======== HELPER FUNCTIONS ========
function generateId() { return Math.random().toString(36).substr(2, 9); }
function getTodayDateStr() { return new Date().toISOString().split('T')[0]; }
function getLocationName(locId) {
    const loc = locations.find(l => l.id === locId);
    return loc ? loc.name : 'Unknown';
}
function getFilteredJetskis() {
    if (currentFilterLocId === 'all') return jetskis;
    return jetskis.filter(j => j.locationId === currentFilterLocId);
}

window.setRole = function(role) {
    currentRole = role;
    document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`btn-role-${role}`).classList.add('active');
    
    // Tự động chuyển View khi chọn Role
    if(role === 'sales') window.switchView('sales-view');
    else if(role === 'ops') window.switchView('ops-view');
    
    // Ẩn/Hiện nút trên Nav tùy theo Role (Tùy chọn: giúp UI gọn hơn)
    const navSales = document.querySelector('[data-view="sales-view"]');
    const navOps = document.querySelector('[data-view="ops-view"]');
    
    if(role === 'sales') { navSales.style.display = 'flex'; navOps.style.display = 'none'; }
    else if(role === 'ops') { navSales.style.display = 'none'; navOps.style.display = 'flex'; }
    else { navSales.style.display = 'flex'; navOps.style.display = 'flex'; }
};

function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<i class="fa-solid fa-circle-check" style="color: var(--status-available);"></i> ${msg}`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ======== EVENT SETUP ========
function setupNavigation() {
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-view');
            switchView(targetId);
        });
    });
}

window.switchView = function(viewId) {
    navBtns.forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-view') === viewId);
    });
    views.forEach(v => {
        v.classList.toggle('active', v.id === viewId);
    });
    
    const gf = document.getElementById('global-filter-container');
    if(viewId === 'manage-view' || viewId === 'reports-view') {
        if(gf) gf.style.display = 'none';
    } else {
        if(gf) gf.style.display = 'block';
    }

    if(viewId === 'reports-view') window.generateReport();
    
    if(viewId === 'sales-view') {
       setTimeout(() => {
           const currHour = new Date().getHours() + ":00";
           const target = document.getElementById('hour-' + currHour);
           if(target) target.scrollIntoView({behavior: "smooth", block: "center"});
       }, 200);
    }
};

function setupFormAndFilters() {
    if(globalFilterSelect) {
        globalFilterSelect.addEventListener('change', (e) => { 
            currentFilterLocId = e.target.value; 
            renderAll(); 
        });
    }
    
    const elAddLocForm = document.getElementById('add-loc-form');
    if(elAddLocForm) {
        elAddLocForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const nm = document.getElementById('loc-name').value.trim();
            if(nm) {
                const newRef = push(child(ref(db), 'waterworld/locations'));
                set(newRef, { name: nm });
                document.getElementById('loc-name').value = '';
            }
        });
    }
    
    const elAddJetskiForm = document.getElementById('add-jetski-form');
    if(elAddJetskiForm) {
        elAddJetskiForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('jetski-name').value.trim();
            const loc = document.getElementById('jetski-location').value;
            if (name && loc) {
                const newRef = push(child(ref(db), 'waterworld/jetskis'));
                set(newRef, { 
                    name: name, locationId: loc, isWorking: true, 
                    status: 'available', endTime: null, currentDuration: 0 
                });
                document.getElementById('jetski-name').value = '';
            }
        });
    }

    const elAddBookingForm = document.getElementById('add-booking-form');
    if(elAddBookingForm) {
        elAddBookingForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('booking-name').value.trim(); 
            const time = document.getElementById('booking-time').value;
            const dur = parseInt(document.getElementById('booking-duration').value); 
            const loc = document.getElementById('booking-location').value;
            const note = document.getElementById('booking-note').value.trim();
            
            if(name && time && loc) {
                window.addBooking({ 
                    name: name, time: time, duration: dur, 
                    locationId: loc, date: getTodayDateStr(), status: 'pending', note: note 
                });
                document.getElementById('booking-name').value = ''; 
                document.getElementById('booking-time').value = ''; 
                document.getElementById('booking-note').value = '';
            }
        });
    }
}

// ======== MANAGEMENT ACTIONS ========
window.deleteLocation = function(id) {
    if(jetskis.filter(j => j.locationId === id).length > 0) return alert(`Không thể xóa do còn Jetski trong điểm này.`);
    if (confirm('Xóa khu vực này khỏi hệ thống?')) {
        set(ref(db, `waterworld/locations/${id}`), null);
    }
};

window.deleteJetski = function(id) { 
    if (confirm('Chắc chắn xóa thiết bị này?')) {
        set(ref(db, `waterworld/jetskis/${id}`), null);
    }
};

window.toggleWorking = function(id) {
    const j = jetskis.find(x => x.id === id);
    if(j) {
        window.updateJetskiStatus(id, {
            isWorking: !j.isWorking,
            status: !j.isWorking ? j.status : 'available',
            endTime: null,
            currentDuration: 0
        });
    }
};

window.cancelBooking = function(id) {
    if (confirm('Hủy lịch đặt trước này?')) {
        window.updateBookingStatus(id, 'cancelled');
    }
};

window.markBookingArrived = function(id) {
    window.updateBookingStatus(id, 'completed');
};

// ======== LOCK JETSKI LOGIC (SALES) ========
window.lockJetski = function(id) {
    const j = jetskis.find(x => x.id === id);
    if(j && j.status === 'available') {
        const c = confirm(`Khóa chiếc ${j.name} này giữ cho khách ngay lập tức?`);
        if(c) {
            window.updateJetskiStatus(id, { status: 'booked' });
        }
    }
};

window.unlockJetski = function(id) {
    const j = jetskis.find(x => x.id === id);
    if(j && j.status === 'booked') {
        window.updateJetskiStatus(id, { status: 'available' });
    }
};

// ======== OPS LOGIC (VẬN HÀNH) ========
window.startJetski = function(id) {
    const inputEl = document.getElementById(`time-input-${id}`);
    const noteEl = document.getElementById(`note-input-${id}`);
    const minutes = parseInt(inputEl.value);
    
    if (isNaN(minutes) || minutes <= 0) { alert('Vui lòng nhập số phút hợp lệ!'); return; }

    const j = jetskis.find(x => x.id === id);
    if (j && j.isWorking) {
        window.updateJetskiStatus(id, {
            status: 'in-use',
            endTime: Date.now() + (minutes * 60 * 1000),
            currentDuration: minutes,
            note: noteEl ? noteEl.value.trim() : '',
            switchLog: []
        });
    }
};

window.finishJetski = function(id) {
    const j = jetskis.find(x => x.id === id);
    if (j && j.status === 'in-use') {
        const now = new Date();
        window.addSession({
            jetskiId: j.id,
            jetskiName: j.name,
            date: now.toISOString().split('T')[0],
            month: now.toISOString().slice(0, 7),
            time: now.toTimeString().slice(0,5),
            durationMinutes: j.currentDuration, 
            note: (j.note || ''),
            switchLog: (j.switchLog || [])
        });
        
        window.updateJetskiStatus(id, {
            status: 'available',
            endTime: null,
            currentDuration: 0,
            note: '',
            switchLog: []
        });
    }
};

window.switchPerson = function(id) {
    const j = jetskis.find(x => x.id === id);
    if(j && j.status === 'in-use') {
        const switchNote = prompt("Ghi chú đổi khách (VD: Áo trắng đổi người áo đen...):");
        if(switchNote !== null && switchNote.trim() !== '') {
            const logs = j.switchLog || [];
            const now = new Date();
            logs.push({ time: now.toTimeString().slice(0,5), note: switchNote.trim() });
            window.updateJetskiStatus(id, { switchLog: logs });
        }
    }
};

// ======== RENDERING ========
function renderAll() {
    renderDropdownsAndLists();
    renderSalesView();
    renderOpsView();
    renderManageJetskiView();
}

function renderDropdownsAndLists() {
    const gfSelect = document.getElementById('global-location-filter');
    const bLocSelect = document.getElementById('booking-location');
    const jLocSelect = document.getElementById('jetski-location');
    
    if(gfSelect) {
        importOptions(gfSelect, true); 
        gfSelect.value = currentFilterLocId;
    }
    if(bLocSelect) importOptions(bLocSelect, false);
    if(jLocSelect) importOptions(jLocSelect, false);
    
    const elManageLocList = document.getElementById('manage-loc-list');
    if(elManageLocList) {
        elManageLocList.innerHTML = '';
        locations.forEach(loc => {
            elManageLocList.innerHTML += `
                <li class="manage-item">
                    <div class="manage-item-info"><i class="fa-solid fa-map-pin" style="color: var(--accent)"></i> <span style="font-weight: 600;">${loc.name}</span></div>
                    <div class="manage-item-actions">
                        <button class="btn-delete" onclick="window.deleteLocation('${loc.id}')"><i class="fa-solid fa-trash"></i></button>
                    </div>
                </li>
            `;
        });
    }
}

function importOptions(selectEl, hasAll) {
    const currentVal = selectEl.value;
    selectEl.innerHTML = ''; 
    if (hasAll) selectEl.innerHTML += `<option value="all">Tất cả các điểm</option>`;
    locations.forEach(l => {
        const selected = l.id === currentVal ? 'selected' : '';
        selectEl.innerHTML += `<option value="${l.id}" ${selected}>${l.name}</option>`;
    });
}

function renderManageJetskiView() {
    const elManageList = document.getElementById('manage-list');
    if(!elManageList) return;
    elManageList.innerHTML = ''; 
    jetskis.forEach(j => {
        const li = document.createElement('li'); 
        li.className = 'manage-item';
        li.innerHTML = `
            <div class="manage-item-info">
                <i class="fa-solid fa-ship" style="color: ${j.isWorking ? 'var(--status-available)' : 'var(--text-muted)'}"></i>
                <div style="display:flex; flex-direction:column; gap: 0.25rem;">
                    <span>${j.name}</span>
                    <div class="status-toggle ${j.isWorking ? 'is-working' : 'is-broken'}" onclick="window.toggleWorking('${j.id}')">
                        <i class="fa-solid ${j.isWorking ? 'fa-check-circle' : 'fa-wrench'}"></i> ${j.isWorking ? 'Hoạt động tốt' : 'Báo hỏng'}
                    </div>
                </div>
            </div>
            <div class="manage-item-actions">
                <span class="loc-tag">${getLocationName(j.locationId)}</span>
                <button class="btn-delete" onclick="window.deleteJetski('${j.id}')"><i class="fa-solid fa-trash"></i></button>
            </div>
        `;
        elManageList.appendChild(li);
    });
}

function renderSalesView() {
    const filtered = getFilteredJetskis();
    const elSalesTotal = document.getElementById('sales-total');
    const elSalesAvailable = document.getElementById('sales-available');
    const elSalesBooked = document.getElementById('sales-booked');
    const elSalesInuse = document.getElementById('sales-inuse');
    const elSalesReservationsList = document.getElementById('sales-reservations-list');
    const elSalesAvailableList = document.getElementById('sales-available-list');
    const elSalesTimeline = document.getElementById('sales-timeline');

    if(elSalesTotal) elSalesTotal.textContent = filtered.filter(j => j.isWorking).length;
    
    const availItems = filtered.filter(j => j.isWorking && j.status === 'available');
    if(elSalesAvailable) elSalesAvailable.textContent = availItems.length;
    
    const bookedItems = filtered.filter(j => j.isWorking && j.status === 'booked');
    if(elSalesBooked) elSalesBooked.textContent = bookedItems.length;
    
    if(elSalesInuse) elSalesInuse.textContent = filtered.filter(j => j.isWorking && j.status === 'in-use').length;

    // Active Reservations
    if(elSalesReservationsList) {
        elSalesReservationsList.innerHTML = '';
        if(bookedItems.length > 0) {
            let html = `<div class="location-group-title" style="color: var(--status-booked);">Đang Khóa Giữ Khách</div><div class="pills-container" style="margin-bottom: 2rem;">`;
            bookedItems.forEach(j => {
                html += `<div class="jetski-pill booked-pill" onclick="window.unlockJetski('${j.id}')" title="Click để Hủy Khóa"><i class="fa-solid fa-lock"></i> ${j.name} (${getLocationName(j.locationId)})</div>`;
            });
            html += `</div>`;
            elSalesReservationsList.innerHTML = html;
        }
    }

    // Available List
    if(elSalesAvailableList) {
        elSalesAvailableList.innerHTML = '';
        if (availItems.length === 0) elSalesAvailableList.innerHTML = '<p style="color: var(--text-muted);">Không có xe trống.</p>';
        else {
            const grouped = {};
            availItems.forEach(j => { if(!grouped[j.locationId]) grouped[j.locationId] = []; grouped[j.locationId].push(j); });
            for(const [locId, list] of Object.entries(grouped)) {
                let html = `<div class="location-group-title">${getLocationName(locId)}</div><div class="pills-container">`;
                list.forEach(j => html += `<div class="jetski-pill" onclick="window.lockJetski('${j.id}')" title="Click để Khóa"><i class="fa-solid fa-water"></i> ${j.name}</div>`);
                html += `</div>`;
                elSalesAvailableList.innerHTML += html;
            }
        }
    }

    // Timeline Rendering
    if(elSalesTimeline) {
        const todayStr = getTodayDateStr();
        const todayBookings = advanceBookings.filter(b => b.date === todayStr && (currentFilterLocId === 'all' || b.locationId === currentFilterLocId));
        const workHours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
        const timelineHtml = [];

        workHours.forEach(hour => {
            const hourStr = hour.toString().padStart(2, '0');
            const bks = todayBookings.filter(b => b.time.startsWith(`${hourStr}:`));
            bks.sort((a,b) => a.time.localeCompare(b.time));

            let contentHtml = '';
            if (bks.length === 0) contentHtml = `<div class="timeline-content empty">Trống / Còn nhận</div>`;
            else {
                contentHtml = `<div class="timeline-booking-cards">`;
                bks.forEach(b => {
                    const opacity = b.status === 'pending' ? '1' : '0.4';
                    const decoration = b.status === 'completed' || b.status === 'cancelled' ? 'text-decoration: line-through;' : '';
                    const titleStr = b.status === 'cancelled' ? `[HỦY] ${b.name}` : b.status === 'completed' ? `[ĐÃ CHẠY] ${b.name}` : b.name;
                    const actionBtn = b.status === 'pending' ? `<button class="btn btn-outline btn-sm" onclick="window.cancelBooking('${b.id}')" title="Hủy lịch"><i class="fa-solid fa-xmark"></i></button>` : '';

                    contentHtml += `
                        <div class="booking-item" style="opacity: ${opacity};">
                            <div class="booking-time-badge" style="${decoration}">${b.time}</div>
                            <div class="booking-info" style="${decoration}">
                                <h4 style="color: ${b.status === 'cancelled' ? 'var(--status-overdue)' : 'inherit'};">${titleStr} <span style="font-size: 0.9em; color: var(--accent);">(${b.duration}p)</span></h4>
                                <p><i class="fa-solid fa-location-dot"></i> ${getLocationName(b.locationId)}</p>
                                ${b.note ? `<p style="margin-top: 0.2rem; font-size: 0.85em; color: var(--status-available);"><i class="fa-solid fa-note-sticky"></i> ${b.note}</p>` : ''}
                            </div>
                            ${actionBtn}
                        </div>
                    `;
                });
                contentHtml += `</div>`;
            }

            timelineHtml.push(`
                <div class="timeline-hour" id="hour-${hourStr}:00">
                    <div class="timeline-time-label">${hourStr}:00</div>
                    <div class="timeline-dot"></div>
                    ${contentHtml}
                </div>
            `);
        });

        elSalesTimeline.innerHTML = timelineHtml.join('');
    }
}

function renderOpsView() {
    const filtered = getFilteredJetskis();
    const now = Date.now();
    const elOpsGridContainer = document.getElementById('ops-grid-container');
    const elOpsStatLocName = document.getElementById('ops-loc-name');

    if(!elOpsGridContainer) return;
    elOpsGridContainer.innerHTML = '';
    if(elOpsStatLocName) elOpsStatLocName.textContent = currentFilterLocId === 'all' ? 'Tất cả điểm' : getLocationName(currentFilterLocId);

    // Bookings for Ops
    const todayStr = getTodayDateStr();
    const pendingOpsB = advanceBookings.filter(b => b.date === todayStr && b.status === 'pending' && (currentFilterLocId === 'all' || b.locationId === currentFilterLocId));
    pendingOpsB.sort((a,b) => a.time.localeCompare(b.time));

    const elOpsBookingPanel = document.getElementById('ops-booking-panel');
    const elOpsBookingList = document.getElementById('ops-booking-list');
    if(elOpsBookingPanel && elOpsBookingList) {
        if(pendingOpsB.length > 0) {
            elOpsBookingPanel.style.display = 'block';
            elOpsBookingList.innerHTML = '';
            pendingOpsB.forEach(b => {
                elOpsBookingList.innerHTML += `
                    <div class="ops-booking-pill" style="flex-wrap: wrap;">
                        <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 0.8rem;">
                            <div style="flex: 1;">
                                <strong style="font-size: 1.1em; color: var(--status-inuse);">${b.time}</strong>
                                <span style="margin-left: 0.5rem;">${b.name} (${b.duration}P) - ${getLocationName(b.locationId)}</span>
                            </div>
                            <button class="btn btn-sm btn-start" style="padding: 0.3rem 0.6rem; font-size: 0.8rem;" onclick="window.markBookingArrived('${b.id}')"><i class="fa-solid fa-check"></i> Đã đến</button>
                        </div>
                        ${b.note ? `<div style="width: 100%; font-size: 0.85em; color: var(--status-available); margin-top: 0.3rem;"><i class="fa-solid fa-note-sticky"></i> ${b.note}</div>` : ''}
                    </div>
                `;
            });
        } else elOpsBookingPanel.style.display = 'none';
    }

    // Grid rendering 
    let statInUse = 0; let statAvailable = 0; let statBooked = 0; let statOverdue = 0;
    if (filtered.length === 0) elOpsGridContainer.innerHTML = '<p style="color: var(--text-muted);">Không có thiết bị phục vụ.</p>';

    const grouped = {};
    filtered.forEach(j => { if(!grouped[j.locationId]) grouped[j.locationId] = []; grouped[j.locationId].push(j); });

    for(const [locId, list] of Object.entries(grouped)) {
        const locContainer = document.createElement('div'); locContainer.className = 'ops-location-section';
        locContainer.innerHTML = `<h2 class="location-group-title" style="color: white; font-size: 1.3rem;">${getLocationName(locId)}</h2>`;
        const grid = document.createElement('div'); grid.className = 'jetski-grid';

        list.forEach(j => {
            const card = document.createElement('div');
            let statusClass = 'status-broken'; let label = 'HỎNG / BẢO TRÌ';
            
            if (j.isWorking) {
                if (j.status === 'available') { statusClass = 'status-available'; label = 'Trống'; statAvailable++; } 
                else if (j.status === 'booked') { statusClass = 'status-booked'; label = 'ĐÃ CHỐT CHỜ KHÁCH'; statBooked++; }
                else {
                    const timeLeft = j.endTime - now;
                    if(timeLeft <= 0) { statusClass = 'status-overdue'; label = 'QUÁ GIỜ'; statOverdue++; } 
                    else { statusClass = 'status-in-use'; label = 'ĐANG CHẠY'; statInUse++; }
                }
            }

            card.className = `glass-card ops-card ${statusClass}`; card.id = `card-${j.id}`;
            let content = `<div class="ops-card-header"><h3>${j.name}</h3><span class="status-badge">${label}</span></div>`;

            if (j.isWorking) {
                if (j.status === 'available' || j.status === 'booked') {
                    let extraMsg = j.status === 'booked' ? `<p style="color: var(--status-booked); font-size: 0.9rem; margin-bottom: 0.5rem; text-align:center;"><i class="fa-solid fa-lock"></i> Đã được Sale Khóa</p>` : '';
                    let cancelBtn = j.status === 'booked' ? `<button class="btn btn-outline" style="width: 100%; margin-top: 0.5rem; border-color: rgba(255,255,255,0.2); color: white;" onclick="window.unlockJetski('${j.id}')">Hủy Khóa / Từ Chối</button>` : '';

                    content += `
                        <div class="ops-action-area">
                            ${extraMsg}
                            <input type="text" id="note-input-${j.id}" placeholder="Ghi chú (Flycam...)" style="width: 100%; margin-bottom: 0.5rem; padding: 0.5rem; border-radius: 6px; border: 1px solid var(--glass-border); background: rgba(0,0,0,0.2); color: white;">
                            <div class="input-row">
                                <input type="number" class="time-input" id="time-input-${j.id}" placeholder="Phút" min="1" value="15">
                                <button class="btn btn-start" onclick="window.startJetski('${j.id}')"><i class="fa-solid fa-play"></i> B.Đầu</button>
                            </div>
                            ${cancelBtn}
                        </div>
                    `;
                } else {
                    content += `
                        <div class="ops-action-area flex-col" style="gap: 0.8rem;">
                            <div class="countdown-display" id="timer-${j.id}">--:--</div>
                            ${ j.note ? `<div style="font-size:0.85rem; color:var(--status-available); text-align:left;"><i class="fa-solid fa-note-sticky"></i> ${j.note}</div>` : '' }
                            ${ (j.switchLog && j.switchLog.length > 0) ? `<div style="font-size:0.8rem; color:white; text-align:left;">` + j.switchLog.map(l => `<div style="margin-top:0.3rem;"><i class="fa-solid fa-right-left text-accent"></i> [${l.time}] ${l.note}</div>`).join('') + `</div>` : '' }
                            <div class="input-row" style="margin-top: 0; width: 100%;">
                                <button class="btn btn-outline" style="flex:1; padding: 0.5rem;" onclick="window.switchPerson('${j.id}')"><i class="fa-solid fa-users"></i> Đổi Khách</button>
                                <button class="btn btn-stop" style="flex:1; padding: 0.5rem;" onclick="window.finishJetski('${j.id}')"><i class="fa-solid fa-flag-checkered"></i> Xong</button>
                            </div>
                        </div>
                    `;
                }
            } else {
                content += `<div class="ops-action-area"><p style="text-align: center; color: var(--text-muted);"><i class="fa-solid fa-triangle-exclamation"></i> Ngừng phục vụ</p></div>`;
            }

            card.innerHTML = content; grid.appendChild(card);
        });
        locContainer.appendChild(grid); elOpsGridContainer.appendChild(locContainer);
    }

    const elOpsStatInuse = document.getElementById('ops-stat-inuse');
    const elOpsStatAvailable = document.getElementById('ops-stat-available');
    const elOpsStatBooked = document.getElementById('ops-stat-booked');
    const elOpsStatOverdue = document.getElementById('ops-stat-overdue');

    if(elOpsStatInuse) elOpsStatInuse.textContent = statInUse; 
    if(elOpsStatAvailable) elOpsStatAvailable.textContent = statAvailable;
    if(elOpsStatBooked) elOpsStatBooked.textContent = statBooked;
    if(elOpsStatOverdue) elOpsStatOverdue.textContent = statOverdue;

    timerLoop(true);
}

function timerLoop(skipSound = false) {
    let playSound = false; let needsFullRender = false; const now = Date.now();
    const audioAlarm = document.getElementById('alarm-sound');

    jetskis.forEach(j => {
        if (j.isWorking && j.status === 'in-use' && j.endTime) {
            const timeLeft = j.endTime - now;
            const timerEl = document.getElementById(`timer-${j.id}`);
            const cardEl = document.getElementById(`card-${j.id}`);
            if (!timerEl || !cardEl) return;
            if (timeLeft > 0) {
                timerEl.textContent = formatTimeLeft(timeLeft);
            } else {
                timerEl.textContent = formatOvertime(timeLeft);
                if (!cardEl.classList.contains('status-overdue')) needsFullRender = true;
                if (!skipSound) playSound = true;
            }
        }
    });

    if (needsFullRender) renderOpsView();
    if (playSound && audioAlarm) audioAlarm.play().catch(e => {});
}

function formatTimeLeft(ms) {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}
function formatOvertime(ms) {
    const secTotal = Math.abs(Math.floor(ms / 1000));
    const min = Math.floor(secTotal / 60);
    const sec = secTotal % 60;
    return `-${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

window.generateReport = function() {
    const elReportType = document.getElementById('report-type');
    const elReportDate = document.getElementById('report-date');
    const elReportMonth = document.getElementById('report-month');
    const elReportTableBody = document.getElementById('report-table-body');
    const elDailyHistoryContainer = document.getElementById('daily-history-container');
    const elHistoryTableBody = document.getElementById('history-table-body');

    if(!elReportType) return;
    const isDaily = elReportType.value === 'daily';
    const compareVal = isDaily ? elReportDate.value : elReportMonth.value;
    if(!compareVal) return alert('Vui lòng chọn thời gian báo cáo');

    const filteredSessions = sessions.filter(s => { 
        if(isDaily) return s.date === compareVal; 
        return s.month === compareVal; 
    });

    let totalSessionsAll = 0; let totalMinutesAll = 0;
    const statsMap = {}; 
    jetskis.forEach(j => { statsMap[j.id] = { name: j.name, loc: j.locationId, count15: 0, count30: 0, countOther: 0, totalMin: 0, totalCount: 0 }; });

    filteredSessions.forEach(s => {
        const jId = s.jetskiId;
        if(statsMap[jId]) {
            let jStat = statsMap[jId];
            jStat.totalCount++; jStat.totalMin += s.durationMinutes;
            if(s.durationMinutes === 15) jStat.count15++;
            else if(s.durationMinutes === 30) jStat.count30++;
            else jStat.countOther++;
            totalSessionsAll++; totalMinutesAll += s.durationMinutes;
        }
    });

    document.getElementById('report-total-sessions').textContent = totalSessionsAll;
    document.getElementById('report-total-minutes').textContent = totalMinutesAll;
    
    if(elReportTableBody) {
        elReportTableBody.innerHTML = '';
        Object.values(statsMap).forEach(st => {
            if(st.totalCount > 0 || jetskis.length < 20) {
                elReportTableBody.innerHTML += `<tr><td>${getLocationName(st.loc)}</td><td style="font-weight: 600; color: var(--accent);">${st.name}</td><td style="font-weight: bold;">${st.totalCount}</td><td>${st.count15}</td><td>${st.count30}</td><td>${st.countOther}</td><td style="color: var(--status-available); font-weight: bold;">${st.totalMin}p</td></tr>`;
            }
        });
    }

    if(isDaily && elDailyHistoryContainer) {
        elDailyHistoryContainer.style.display = 'block'; 
        if(elHistoryTableBody) {
            elHistoryTableBody.innerHTML = '';
            const sortedSessions = [...filteredSessions].sort((a,b) => b.time.localeCompare(a.time));
            if(sortedSessions.length === 0) elHistoryTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center;">Không có dữ liệu.</td></tr>';
            else {
                sortedSessions.forEach(s => {
                    const jname = s.jetskiName || 'Đã xóa';
                    const loc = locations.find(l => l.id === s.locationId)?.name || '-';
                    let extra = '';
                    if(s.note) extra += `<br><span style="font-size:0.8em;color:var(--text-muted)"><i class="fa-solid fa-note-sticky"></i> ${s.note}</span>`;
                    elHistoryTableBody.innerHTML += `<tr><td>${s.time}</td><td style="color: var(--accent); font-weight:500;">${jname}${extra}</td><td>${loc}</td><td><span class="status-badge" style="background: var(--status-inuse-glass); color: var(--status-inuse);">${s.durationMinutes} Phút</span></td></tr>`;
                });
            }
        }
    } else if(elDailyHistoryContainer) elDailyHistoryContainer.style.display = 'none';
}

document.addEventListener('DOMContentLoaded', initApp);
