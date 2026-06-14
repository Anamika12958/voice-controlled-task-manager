document.addEventListener('DOMContentLoaded', () => {
    // 1. Initialize State
    let tasks = JSON.parse(localStorage.getItem('tasks')) || [];
    let currentFilter = 'all';

    // 2. DOM Elements
    const taskForm = document.getElementById('task-form');
    const taskInput = document.getElementById('task-input');
    const reminderInput = document.getElementById('reminder-input');
    const taskList = document.getElementById('task-list');
    const micBtn = document.getElementById('mic-btn');
    const speechStatus = document.getElementById('speech-status');
    const searchInput = document.getElementById('search-input');
    const filterBtns = document.querySelectorAll('.filter-btn');

    const totalTasksEl = document.getElementById('total-tasks');
    const completedTasksEl = document.getElementById('completed-tasks');
    const pendingTasksEl = document.getElementById('pending-tasks');
    const progressPercentageEl = document.getElementById('progress-percentage');

    // 3. Request Notification Permission
    function requestNotificationPermission() {
        if ("Notification" in window) {
            if (Notification.permission !== "granted" && Notification.permission !== "denied") {
                Notification.requestPermission();
            }
        }
    }
    
    // Request permission immediately or we can do it on first reminder set. Doing it on load for convenience.
    requestNotificationPermission();

    // 4. Speech Recognition Setup
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    let recognition;
    if (SpeechRecognition) {
        recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        recognition.onstart = () => {
            micBtn.classList.add('recording');
            speechStatus.classList.remove('hidden');
        };

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            taskInput.value = transcript;
            // Optionally auto-submit if confident, but better to let user review
        };

        recognition.onerror = (event) => {
            console.error('Speech recognition error', event.error);
            speechStatus.textContent = 'Error: ' + event.error;
            setTimeout(() => {
                speechStatus.classList.add('hidden');
                speechStatus.textContent = 'Listening...';
            }, 3000);
        };

        recognition.onend = () => {
            micBtn.classList.remove('recording');
            speechStatus.classList.add('hidden');
        };
    } else {
        micBtn.style.display = 'none'; // Hide if not supported
    }

    micBtn.addEventListener('click', () => {
        if (recognition) {
            try {
                recognition.start();
            } catch (e) {
                // Ignore if already started
            }
        } else {
            alert("Speech Recognition API is not supported in this browser.");
        }
    });

    // 5. Core Functions
    function saveTasks() {
        localStorage.setItem('tasks', JSON.stringify(tasks));
        updateStats();
    }

    function addTask(e) {
        e.preventDefault();
        const title = taskInput.value.trim();
        const reminder = reminderInput.value;

        if (!title) return;

        const newTask = {
            id: Date.now().toString(),
            title: title,
            createdAt: new Date().toISOString(),
            reminder: reminder ? new Date(reminder).toISOString() : null,
            completed: false,
            reminded: false
        };

        tasks.unshift(newTask);
        saveTasks();
        renderTasks();

        taskInput.value = '';
        reminderInput.value = '';
        
        // Ensure notifications are allowed if they set a reminder
        if (reminder) {
            requestNotificationPermission();
        }
    }

    function toggleTaskComplete(id) {
        tasks = tasks.map(task => {
            if (task.id === id) {
                return { ...task, completed: !task.completed };
            }
            return task;
        });
        saveTasks();
        renderTasks();
    }

    function deleteTask(id) {
        tasks = tasks.filter(task => task.id !== id);
        saveTasks();
        renderTasks();
    }

    // 6. Rendering and Filtering
    function renderTasks() {
        const searchTerm = searchInput.value.toLowerCase();
        
        let filteredTasks = tasks.filter(task => {
            const matchesSearch = task.title.toLowerCase().includes(searchTerm);
            let matchesFilter = true;
            
            if (currentFilter === 'pending') matchesFilter = !task.completed;
            if (currentFilter === 'completed') matchesFilter = task.completed;
            
            return matchesSearch && matchesFilter;
        });

        taskList.innerHTML = '';

        if (filteredTasks.length === 0) {
            taskList.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-clipboard-list"></i>
                    <p>No tasks found.</p>
                </div>
            `;
            return;
        }

        filteredTasks.forEach(task => {
            const li = document.createElement('li');
            li.className = `task-item ${task.completed ? 'completed' : ''}`;
            
            let reminderText = 'No reminder';
            if (task.reminder) {
                const rDate = new Date(task.reminder);
                reminderText = rDate.toLocaleDateString() + ' ' + rDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            }
            
            const createdDate = new Date(task.createdAt).toLocaleDateString();

            li.innerHTML = `
                <div class="task-content">
                    <span class="task-title">${task.title}</span>
                    <div class="task-meta">
                        <span><i class="fa-regular fa-calendar"></i> ${createdDate}</span>
                        ${task.reminder ? `<span class="reminder-time"><i class="fa-regular fa-bell"></i> ${reminderText}</span>` : ''}
                    </div>
                </div>
                <div class="task-actions">
                    <button class="action-btn complete-btn" onclick="window.toggleTaskComplete('${task.id}')" title="Toggle Completion">
                        <i class="fa-solid fa-check-circle"></i>
                    </button>
                    <button class="action-btn delete-btn" onclick="window.deleteTask('${task.id}')" title="Delete Task">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            `;
            taskList.appendChild(li);
        });
    }

    function updateStats() {
        const total = tasks.length;
        const completed = tasks.filter(t => t.completed).length;
        const pending = total - completed;
        const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);

        totalTasksEl.textContent = total;
        completedTasksEl.textContent = completed;
        pendingTasksEl.textContent = pending;
        progressPercentageEl.textContent = `${percentage}%`;
    }

    // 7. Reminders Engine
    function checkReminders() {
        const now = new Date();
        let changed = false;

        tasks.forEach(task => {
            if (task.reminder && !task.completed && !task.reminded) {
                const reminderTime = new Date(task.reminder);
                // Trigger if we have reached or passed the reminder time
                if (now >= reminderTime) {
                    triggerReminder(task);
                    task.reminded = true;
                    changed = true;
                }
            }
        });

        if (changed) {
            saveTasks();
        }
    }

    function triggerReminder(task) {
        const msg = `Reminder: ${task.title}`;
        
        // 1. Notification API
        if ("Notification" in window && Notification.permission === "granted") {
            new Notification("VoiceTasker Reminder", {
                body: msg,
                icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MTIgNTEyIj48cGF0aCBmaWxsPSIjMDBkMmZmIiBkPSJNMjU2IDUxMmMxNDEuNCAwIDI1Ni0xMTQuNiAyNTYtMjU2UzM5Ny40IDAgMjU2IDBTMCAxMTQuNiAwIDI1NlMxMTQuNiA1MTIgMjU2IDUxMnpNMjMyIDI1NlYzOThjMCAxMy4zIDEwLjcgMjQgMjQgMjRzMjQtMTAuNyAyNC0yNFYyNTZ2LThjMC0xMy4zLTEwLjctMjQtMjQtMjRzLTI0IDEwLjctMjQgMjR2OHoiLz48L3N2Zz4=" // Simple SVG icon for notification
            });
        }

        // 2. Speech Synthesis API
        if ('speechSynthesis' in window) {
            const utterance = new SpeechSynthesisUtterance(msg);
            utterance.rate = 1.0;
            window.speechSynthesis.speak(utterance);
        }

        // 3. Browser Alert
        // We use a slight timeout so that the voice can start speaking and notification can pop up before the main thread is blocked by alert()
        setTimeout(() => {
            alert(msg);
        }, 100);
    }

    // 8. Event Listeners
    taskForm.addEventListener('submit', addTask);
    
    searchInput.addEventListener('input', renderTasks);
    
    filterBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            filterBtns.forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentFilter = e.target.dataset.filter;
            renderTasks();
        });
    });

    // Expose functions to window for onclick handlers in HTML string
    window.toggleTaskComplete = toggleTaskComplete;
    window.deleteTask = deleteTask;

    // 9. Init
    updateStats();
    renderTasks();
    setInterval(checkReminders, 10000); // Check every 10 seconds
});
