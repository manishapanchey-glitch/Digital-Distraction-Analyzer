const STORAGE_KEY = "digital-productivity-analyzer-state";
const API_BASE_URL = window.location.origin.startsWith("http")
    ? window.location.origin
    : "http://127.0.0.1:5000";

const defaultState = {
    user: {
        name: "",
        age: "",
        email: ""
    },
    analyses: [],
    draftApps: [],
    draftStudyHours: 1,
    draftEntriesSaved: false,
    activePage: "home",
    isLoggedIn: false
};

const pageMeta = {
    home: { title: "Home", kicker: "Input Entries" },
    dashboard: { title: "Dashboard", kicker: "Analyzed Data" },
    weekly: { title: "Weekly Analysis", kicker: "7-Day Analysis" },
    history: { title: "History", kicker: "Stored Data" },
    profile: { title: "Profile / Settings", kicker: "User Information" }
};

let state = loadState();
let comparisonChartInstance = null;
let weeklyChartInstance = null;

const loginPage = document.getElementById("login-page");
const appShell = document.getElementById("app-shell");
const loginForm = document.getElementById("login-form");
const screenEntryForm = document.getElementById("screen-entry-form");
const saveEntriesButton = document.getElementById("save-entries-btn");
const analyzeDayButton = document.getElementById("analyze-day-btn");
const screenSlider = document.getElementById("screen-slider");
const studySlider = document.getElementById("study-slider");
const navLinks = document.querySelectorAll(".nav-link");

loginForm.addEventListener("submit", handleLogin);
screenEntryForm.addEventListener("submit", handleScreenEntrySubmit);
saveEntriesButton.addEventListener("click", handleSaveEntries);
analyzeDayButton.addEventListener("click", handleAnalyzeDay);
screenSlider.addEventListener("input", renderSliderValues);
studySlider.addEventListener("input", handleStudySliderInput);

navLinks.forEach((link) => {
    link.addEventListener("click", () => {
        const action = link.dataset.action;
        const page = link.dataset.page;

        if (action === "logout") {
            logout();
            return;
        }

        showPage(page);
    });
});

renderApp();
initializeApp();

function loadState() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
        return cloneData(defaultState);
    }

    try {
        const parsed = JSON.parse(saved);
        return {
            ...cloneData(defaultState),
            ...parsed,
            user: {
                ...cloneData(defaultState.user),
                ...(parsed.user || {})
            },
            analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
            draftApps: Array.isArray(parsed.draftApps) ? parsed.draftApps : [],
            draftStudyHours: typeof parsed.draftStudyHours === "number" ? parsed.draftStudyHours : 1,
            draftEntriesSaved: Boolean(parsed.draftEntriesSaved)
        };
    } catch (error) {
        return cloneData(defaultState);
    }
}

function persistState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

async function handleLogin(event) {
    event.preventDefault();

    const user = {
        name: document.getElementById("name-input").value.trim(),
        age: document.getElementById("age-input").value.trim(),
        email: document.getElementById("email-input").value.trim()
    };

    if (!user.name || !user.age || !user.email) {
        window.alert("Please complete your name, age, and email before logging in.");
        return;
    }

    try {
        const response = await apiRequest("/save-user", {
            method: "POST",
            body: JSON.stringify(user)
        });
        state.user = response.user || user;
    } catch (error) {
        state.user = user;
        console.error("Unable to save user to backend:", error);
    }

    state.isLoggedIn = true;
    state.activePage = "home";
    persistState();
    renderApp();
}

function logout() {
    state.isLoggedIn = false;
    state.activePage = "home";
    persistState();
    renderApp();
}

function showPage(pageId) {
    state.activePage = pageId;
    persistState();
    renderApp();
}

function handleScreenEntrySubmit(event) {
    event.preventDefault();

    const app = document.getElementById("app-select").value;
    const screenTime = Number(screenSlider.value);

    if (!app) {
        return;
    }

    state.draftApps.push({
        app,
        screenTime
    });
    state.draftEntriesSaved = false;
    persistState();
    screenEntryForm.reset();
    screenSlider.value = "2";
    renderApp();
}

function handleSaveEntries() {
    if (!state.draftApps.length) {
        return;
    }

    state.draftEntriesSaved = true;
    persistState();
    renderApp();
}

function handleStudySliderInput() {
    state.draftStudyHours = Number(studySlider.value);
    persistState();
    renderSliderValues();
    renderDraftSummary();
}

async function handleAnalyzeDay() {
    if (!state.draftApps.length) {
        return;
    }

    const analysisDate = formatDateKey(new Date());
    const screenTime = state.draftApps.reduce((sum, entry) => sum + entry.screenTime, 0);
    const newAnalysis = {
        id: `${analysisDate}-${Date.now()}`,
        date: analysisDate,
        createdAt: new Date().toISOString(),
        apps: cloneData(state.draftApps),
        screenTime,
        studyTime: Number(studySlider.value)
    };

    try {
        await Promise.all(newAnalysis.apps.map((entry) => apiRequest("/add-data", {
            method: "POST",
            body: JSON.stringify({
                app: entry.app,
                time: entry.screenTime,
                study: newAnalysis.studyTime,
                date: analysisDate
            })
        })));
    } catch (error) {
        console.error("Unable to save analysis to backend:", error);
    }

    state.analyses = [newAnalysis, ...state.analyses];

    state.draftApps = [];
    state.draftStudyHours = Number(studySlider.value);
    state.draftEntriesSaved = false;
    state.activePage = "dashboard";
    persistState();
    renderApp();
}

function renderApp() {
    if (state.isLoggedIn) {
        loginPage.classList.add("hidden");
        appShell.classList.remove("hidden");
    } else {
        loginPage.classList.remove("hidden");
        appShell.classList.add("hidden");
    }

    renderUser();
    renderPages();
    renderSliderValues();
    renderDraftEntries();
    renderDraftSummary();
    renderDashboard();
    renderWeekly();
    renderHistory();
    renderProfile();
}

async function initializeApp() {
    try {
        await apiRequest("/health");

        if (state.user.email) {
            await hydrateUser(state.user.email);
        }

        await hydrateAnalyses();
    } catch (error) {
        console.warn("Backend is unavailable. Falling back to local storage only.", error);
    }

    renderApp();
}

function renderUser() {
    const name = state.user.name || "User";
    const initials = name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("") || "U";

    document.getElementById("topbar-name").textContent = name;
    document.getElementById("avatar-initials").textContent = initials;
    document.getElementById("name-input").value = state.user.name || "";
    document.getElementById("age-input").value = state.user.age || "";
    document.getElementById("email-input").value = state.user.email || "";
}

function renderPages() {
    const activePage = state.activePage in pageMeta ? state.activePage : "home";
    const pages = document.querySelectorAll(".page");

    pages.forEach((page) => {
        page.classList.toggle("active", page.id === activePage);
    });

    navLinks.forEach((link) => {
        link.classList.toggle("active", link.dataset.page === activePage);
    });

    document.getElementById("page-title").textContent = pageMeta[activePage].title;
    document.getElementById("page-kicker").textContent = pageMeta[activePage].kicker;
}

function renderSliderValues() {
    const studyValue = typeof state.draftStudyHours === "number" ? state.draftStudyHours : 1;
    studySlider.value = String(studyValue);
    document.getElementById("screen-slider-value").textContent = `${Number(screenSlider.value).toFixed(1)}h`;
    document.getElementById("study-slider-value").textContent = `${Number(studySlider.value).toFixed(1)}h`;
}

function renderDraftEntries() {
    const container = document.getElementById("draft-entries");

    container.innerHTML = state.draftApps.length
        ? state.draftApps.map((entry, index) => `
            <div class="list-item">
                <strong>${index + 1}. ${escapeHtml(entry.app)}</strong>
                <span>${entry.screenTime.toFixed(1)} hours of screen time saved for today's draft.</span>
            </div>
        `).join("")
        : `<div class="empty-state">No app entries yet. Add apps one by one from the dropdown.</div>`;
}

function renderDraftSummary() {
    const container = document.getElementById("draft-summary");
    const totalScreen = state.draftApps.reduce((sum, entry) => sum + entry.screenTime, 0);
    const studyHours = Number(studySlider.value);

    container.innerHTML = `
        <div class="list-item">
            <strong>${state.draftApps.length} app entries queued</strong>
            <span>Total screen time draft: ${totalScreen.toFixed(1)}h</span>
        </div>
        <div class="list-item">
            <strong>Study hour card ready</strong>
            <span>Current study hour selection: ${studyHours.toFixed(1)}h</span>
        </div>
        <div class="list-item ${state.draftEntriesSaved ? "saved-item" : ""}">
            <strong>${state.draftEntriesSaved ? "App entries saved" : "Next step"}</strong>
            <span>${state.draftEntriesSaved ? "Now set study hours below and click Analyze My Day." : "Finish your app list, then set study hours and analyze your day at once."}</span>
        </div>
    `;
}

function renderDashboard() {
    const metrics = computeMetrics();
    document.getElementById("metric-screen").textContent = `${metrics.totalScreen.toFixed(1)}h`;
    document.getElementById("metric-study").textContent = `${metrics.totalStudy.toFixed(1)}h`;
    document.getElementById("metric-productivity").textContent = `${metrics.productivityScore}%`;
    document.getElementById("metric-distraction").textContent = `${metrics.distractionScore}%`;

    renderComparisonChart();
    renderTopApps();
    renderProductivityRing(metrics);
    renderDashboardInsights(metrics);
}

function computeMetrics() {
    const currentAnalysis = getCurrentAnalysis();
    const totalScreen = currentAnalysis ? currentAnalysis.screenTime : 0;
    const totalStudy = currentAnalysis ? currentAnalysis.studyTime : 0;
    const productivityScore = totalScreen === 0 ? 0 : Math.min(100, Math.round((totalStudy / totalScreen) * 100));
    const distractionScore = totalScreen === 0 ? 0 : Math.max(0, Math.min(100, Math.round(((totalScreen - totalStudy) / totalScreen) * 100)));
    const averageScreen = totalScreen;
    const averageStudy = totalStudy;

    return { totalScreen, totalStudy, productivityScore, distractionScore, averageScreen, averageStudy };
}

function renderComparisonChart() {
    const currentAnalysis = getCurrentAnalysis();
    const canvas = document.getElementById("comparison-chart-canvas");
    const emptyState = document.getElementById("comparison-chart-empty");

    destroyChart("comparison");

    if (!currentAnalysis || !currentAnalysis.apps.length || typeof window.Chart === "undefined") {
        canvas.classList.add("hidden");
        emptyState.classList.remove("hidden");
        return;
    }

    const labels = currentAnalysis.apps.map((entry) => entry.app).concat("Study Time");
    const screenData = currentAnalysis.apps.map((entry) => Number(entry.screenTime) || 0).concat(0);
    const studyData = currentAnalysis.apps.map(() => 0).concat(Number(currentAnalysis.studyTime) || 0);

    canvas.classList.remove("hidden");
    emptyState.classList.add("hidden");

    comparisonChartInstance = new window.Chart(canvas, {
        type: "bar",
        data: {
            labels,
            datasets: [
                {
                    label: "Screen Time",
                    data: screenData,
                    backgroundColor: "#ff7a1a",
                    borderRadius: 14,
                    borderSkipped: false,
                    maxBarThickness: 36
                },
                {
                    label: "Study Time",
                    data: studyData,
                    backgroundColor: "#ffb347",
                    borderRadius: 14,
                    borderSkipped: false,
                    maxBarThickness: 36
                }
            ]
        },
        options: buildChartOptions({
            maintainAspectRatio: false,
            scales: {
                x: {
                    ticks: {
                        color: "#d9d9d9"
                    },
                    grid: {
                        display: false
                    }
                },
                y: {
                    beginAtZero: true,
                    ticks: {
                        color: "#9a9a9a",
                        callback: (value) => `${value}h`
                    },
                    grid: {
                        color: "rgba(255, 255, 255, 0.08)"
                    }
                }
            }
        })
    });
}

function renderTopApps() {
    const container = document.getElementById("top-apps");
    const topApps = getAppRatings().slice(0, 5);

    container.innerHTML = topApps.length
        ? topApps.map((item, index) => `
            <div class="list-item">
                <strong>${index + 1}. ${escapeHtml(item.app)}</strong>
                <span>${item.totalTime.toFixed(1)}h total screen time analyzed</span>
            </div>
        `).join("")
        : `<div class="empty-state">Top apps will appear after you analyze a day.</div>`;
}

function renderProductivityRing(metrics) {
    const ring = document.getElementById("productivity-ring");
    const ringScore = document.getElementById("ring-score");
    const ringSummary = document.getElementById("ring-summary");
    const score = metrics.productivityScore;

    ring.style.setProperty("--progress", `${score}%`);
    ringScore.textContent = `${score}%`;

    ringSummary.innerHTML = getCurrentAnalysis()
        ? `
            <div class="list-item">
                <strong>${getProductivityBand(score)}</strong>
                <span>Your current balance between study hours and screen time is shaping this ring score.</span>
            </div>
            <div class="list-item">
                <strong>${metrics.averageStudy.toFixed(1)}h average study</strong>
                <span>${metrics.averageScreen.toFixed(1)}h average screen time across analyzed days.</span>
            </div>
        `
        : `<div class="empty-state">Analyze a day to see your productivity ring.</div>`;
}

function renderDashboardInsights(metrics) {
    const container = document.getElementById("dashboard-insights");
    const appRatings = getAppRatings();

    if (!getCurrentAnalysis()) {
        container.innerHTML = `<div class="empty-state">Analyze a day to unlock smart suggestions and productivity ratings.</div>`;
        return;
    }

    const mostViewedApp = appRatings[0];
    const weakestApp = [...appRatings].sort((a, b) => a.productivityRatio - b.productivityRatio)[0] || mostViewedApp;
    const insights = [
        {
            title: "Smart suggestion",
            body: getSmartSuggestion(metrics, mostViewedApp, weakestApp)
        },
        {
            title: "Improvement suggestion",
            body: getImprovementSuggestion(metrics)
        },
        {
            title: `Most viewed app: ${mostViewedApp ? mostViewedApp.app : "No data"}`,
            body: mostViewedApp ? `${mostViewedApp.totalTime.toFixed(1)}h tracked with rating ${mostViewedApp.label}.` : "Start analyzing to rank your apps."
        },
        ...appRatings.slice(0, 5).map((item) => ({
            title: `${item.app} ${item.label}`,
            body: `${item.totalTime.toFixed(1)}h tracked. Productivity ratio: ${item.productivityRatio}%.`
        }))
    ];

    container.innerHTML = insights.map((item, index) => `
        <div class="insight-item ${index >= 3 ? "rating-item" : ""}">
            <strong>${escapeHtml(item.title)}</strong>
            <span>${escapeHtml(item.body)}</span>
        </div>
    `).join("");
}

function getAppRatings() {
    const totals = new Map();
    const currentAnalysis = getCurrentAnalysis();

    if (!currentAnalysis) {
        return [];
    }

    const totalDayScreen = Math.max(currentAnalysis.screenTime, 1);
    currentAnalysis.apps.forEach((entry) => {
        const current = totals.get(entry.app) || {
            app: entry.app,
            totalTime: 0,
            estimatedStudy: 0
        };

        const proportionalStudy = currentAnalysis.studyTime * (entry.screenTime / totalDayScreen);
        current.totalTime += entry.screenTime;
        current.estimatedStudy += proportionalStudy;
        totals.set(entry.app, current);
    });

    return [...totals.values()]
        .map((item) => {
            const productivityRatio = item.totalTime === 0 ? 0 : Math.round((item.estimatedStudy / item.totalTime) * 100);
            return {
                ...item,
                productivityRatio: Math.max(0, Math.min(100, productivityRatio)),
                label: rateProductivity(productivityRatio)
            };
        })
        .sort((a, b) => b.totalTime - a.totalTime);
}

function getSmartSuggestion(metrics, mostViewedApp, weakestApp) {
    if (!mostViewedApp) {
        return "Build a few daily logs first so the app can learn your distraction pattern.";
    }

    if (metrics.productivityScore < 40) {
        return `Your day is leaning heavily toward screen time. Try reducing ${mostViewedApp.app} by 30 minutes and move that time into a focused study block.`;
    }

    if (weakestApp && weakestApp.productivityRatio < 50) {
        return `${weakestApp.app} is pulling your score down. Pair its usage with a timer or open it only after your study goal is complete.`;
    }

    return `Your balance is improving. Keep your strongest routine and protect your highest-focus hours before opening ${mostViewedApp.app}.`;
}

function getImprovementSuggestion(metrics) {
    if (metrics.averageStudy < 2) {
        return "Push your study time above 2 hours on more days to lift your productivity band faster.";
    }

    if (metrics.distractionScore > 55) {
        return "Your distraction score is still high. Batch entertainment apps into one limited window instead of checking them all day.";
    }

    return "You are in a healthier range. Aim for a slightly better study-to-screen ratio to move toward Excellent.";
}

function rateProductivity(score) {
    if (score >= 85) {
        return "Excellent";
    }
    if (score >= 70) {
        return "Good";
    }
    if (score >= 50) {
        return "Fair";
    }
    if (score >= 30) {
        return "Low";
    }
    return "Very Low";
}

function getProductivityBand(score) {
    if (score >= 85) {
        return "Excellent focus balance";
    }
    if (score >= 70) {
        return "Good momentum";
    }
    if (score >= 50) {
        return "Fair consistency";
    }
    if (score >= 30) {
        return "Low productivity trend";
    }
    return "Very low productivity trend";
}

function renderWeekly() {
    const weeklyData = getWeeklyData();
    const canvas = document.getElementById("weekly-chart-canvas");
    const emptyState = document.getElementById("weekly-chart-empty");

    destroyChart("weekly");

    if (!getUniqueDailyAnalyses().length || typeof window.Chart === "undefined") {
        canvas.classList.add("hidden");
        emptyState.classList.remove("hidden");
    } else {
        canvas.classList.remove("hidden");
        emptyState.classList.add("hidden");

        weeklyChartInstance = new window.Chart(canvas, {
            type: "bar",
            data: {
                labels: weeklyData.map((item) => item.label),
                datasets: [
                    {
                        label: "Screen Time",
                        data: weeklyData.map((item) => item.screenTime),
                        backgroundColor: "#ff7a1a",
                        borderRadius: 12,
                        borderSkipped: false,
                        maxBarThickness: 28
                    },
                    {
                        label: "Study Time",
                        data: weeklyData.map((item) => item.studyTime),
                        backgroundColor: "#ffb347",
                        borderRadius: 12,
                        borderSkipped: false,
                        maxBarThickness: 28
                    }
                ]
            },
            options: buildChartOptions({
                maintainAspectRatio: false,
                scales: {
                    x: {
                        stacked: false,
                        ticks: {
                            color: "#d9d9d9"
                        },
                        grid: {
                            display: false
                        }
                    },
                    y: {
                        beginAtZero: true,
                        ticks: {
                            color: "#9a9a9a",
                            callback: (value) => `${value}h`
                        },
                        grid: {
                            color: "rgba(255, 255, 255, 0.08)"
                        }
                    }
                }
            })
        });
    }

    const totalScreen = weeklyData.reduce((sum, day) => sum + day.screenTime, 0);
    const totalStudy = weeklyData.reduce((sum, day) => sum + day.studyTime, 0);
    const firstHalfStudy = weeklyData.slice(0, 3).reduce((sum, day) => sum + day.studyTime, 0);
    const secondHalfStudy = weeklyData.slice(-3).reduce((sum, day) => sum + day.studyTime, 0);
    const productivityTrend = secondHalfStudy >= firstHalfStudy ? "Productivity is increasing across the last few days." : "Productivity dipped in the later part of the week.";
    const screenPattern = totalScreen > totalStudy ? "Screen time is still outweighing study time this week." : "Study time is keeping pace with screen use this week.";

    document.getElementById("weekly-insights").innerHTML = getUniqueDailyAnalyses().length
        ? `
            <div class="insight-item">
                <strong>${productivityTrend}</strong>
                <span>Your recent study sessions suggest how your focus trend is moving over the last 7 days.</span>
            </div>
            <div class="insight-item">
                <strong>${screenPattern}</strong>
                <span>Total screen time: ${totalScreen.toFixed(1)}h. Total study time: ${totalStudy.toFixed(1)}h.</span>
            </div>
            <div class="insight-item">
                <strong>Best focus day: ${findBestFocusDay(weeklyData)}</strong>
                <span>The strongest day is based on the highest study-to-screen balance.</span>
            </div>
        `
        : `<div class="empty-state">Analyze at least one day to unlock weekly insights.</div>`;
}

function getWeeklyData() {
    const days = [];
    const today = new Date();
    const dailyAnalyses = getUniqueDailyAnalyses();

    for (let offset = 6; offset >= 0; offset -= 1) {
        const current = new Date(today);
        current.setDate(today.getDate() - offset);
        const key = formatDateKey(current);
        const analyses = dailyAnalyses.filter((entry) => entry.date === key);

        days.push({
            label: current.toLocaleDateString(undefined, { weekday: "short" }),
            screenTime: analyses.reduce((sum, entry) => sum + entry.screenTime, 0),
            studyTime: analyses.reduce((sum, entry) => sum + entry.studyTime, 0)
        });
    }

    return days;
}

function getCurrentAnalysis() {
    return state.analyses[0] || null;
}

function getUniqueDailyAnalyses() {
    const seen = new Set();
    return state.analyses.filter((analysis) => {
        if (seen.has(analysis.date)) {
            return false;
        }
        seen.add(analysis.date);
        return true;
    });
}

function findBestFocusDay(weeklyData) {
    const best = [...weeklyData].sort((a, b) => {
        const scoreA = a.studyTime - a.screenTime * 0.4;
        const scoreB = b.studyTime - b.screenTime * 0.4;
        return scoreB - scoreA;
    })[0];

    return best ? best.label : "No data";
}

function renderHistory() {
    const container = document.getElementById("history-list");

    container.innerHTML = state.analyses.length
        ? state.analyses.map((day) => `
            <div class="history-item day-history-item">
                <div class="history-main">
                    <strong>${formatDate(day.date)}${day.createdAt ? ` at ${formatTime(day.createdAt)}` : ""}</strong>
                    <span>${day.apps.length} app entries analyzed on this day.</span>
                    <div class="history-app-list">${day.apps.map((entry) => `<span class="history-pill">${escapeHtml(entry.app)} ${Number(entry.screenTime).toFixed(1)}h</span>`).join("")}</div>
                </div>
                <div class="history-meta">
                    <span class="history-pill">Screen time: ${Number(day.screenTime).toFixed(1)}h</span>
                    <span class="history-pill">Study time: ${Number(day.studyTime).toFixed(1)}h</span>
                    <span class="history-pill">Productivity: ${getAnalysisProductivityScore(day)}%</span>
                </div>
            </div>
        `).join("")
        : `<div class="empty-state">No history yet. Analyze your day to store it here.</div>`;
}

function renderProfile() {
    document.getElementById("profile-name").textContent = state.user.name || "User";
    document.getElementById("profile-age").textContent = state.user.age || "--";
    document.getElementById("profile-email").textContent = state.user.email || "--";
}

function formatDate(dateString) {
    return new Date(`${dateString}T00:00:00`).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
    });
}

function formatTime(dateTimeString) {
    return new Date(dateTimeString).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit"
    });
}

function getAnalysisProductivityScore(analysis) {
    const screenTime = Number(analysis.screenTime) || 0;
    const studyTime = Number(analysis.studyTime) || 0;
    return screenTime === 0 ? 0 : Math.min(100, Math.round((studyTime / screenTime) * 100));
}

function formatDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function buildChartOptions(overrides = {}) {
    return {
        responsive: true,
        plugins: {
            legend: {
                labels: {
                    color: "#f3f3f3",
                    boxWidth: 12,
                    boxHeight: 12,
                    usePointStyle: true,
                    pointStyle: "rectRounded",
                    padding: 18
                }
            },
            tooltip: {
                backgroundColor: "#101010",
                borderColor: "rgba(255, 122, 26, 0.28)",
                borderWidth: 1,
                titleColor: "#f8f8f8",
                bodyColor: "#d5d5d5",
                callbacks: {
                    label: (context) => `${context.dataset.label}: ${Number(context.parsed.y || 0).toFixed(1)}h`
                }
            }
        },
        ...overrides
    };
}

function destroyChart(chartName) {
    if (chartName === "comparison" && comparisonChartInstance) {
        comparisonChartInstance.destroy();
        comparisonChartInstance = null;
    }

    if (chartName === "weekly" && weeklyChartInstance) {
        weeklyChartInstance.destroy();
        weeklyChartInstance = null;
    }
}

function cloneData(value) {
    return JSON.parse(JSON.stringify(value));
}

function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_BASE_URL}${path}`, {
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        },
        ...options
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload.message || `Request failed with status ${response.status}`);
    }

    return payload;
}

async function hydrateUser(email) {
    try {
        const response = await apiRequest(`/user?email=${encodeURIComponent(email)}`);
        if (response.user) {
            state.user = response.user;
            state.isLoggedIn = true;
            persistState();
        }
    } catch (error) {
        console.warn("Unable to hydrate user from backend:", error);
    }
}

async function hydrateAnalyses() {
    const response = await apiRequest("/get-data");
    const grouped = new Map();

    response.forEach((entry) => {
        const date = entry.date || formatDateKey(new Date());
        const current = grouped.get(date) || {
            id: `${date}-server`,
            date,
            createdAt: `${date}T00:00:00`,
            apps: [],
            screenTime: 0,
            studyTime: 0
        };

        const screenTime = Number(entry.time) || 0;
        const studyTime = Number(entry.study) || 0;

        current.apps.push({
            app: entry.app,
            screenTime
        });
        current.screenTime += screenTime;
        current.studyTime = Math.max(current.studyTime, studyTime);

        grouped.set(date, current);
    });

    const backendAnalyses = [...grouped.values()].sort((a, b) => {
        if (a.date === b.date) {
            return String(b.id).localeCompare(String(a.id));
        }
        return b.date.localeCompare(a.date);
    });

    if (backendAnalyses.length) {
        state.analyses = backendAnalyses;
        persistState();
    }
}
