document.addEventListener('DOMContentLoaded', () => {
    
    // --- Global Elements ---
    const loader = document.getElementById('loader');
    const toast = document.getElementById('toast');
    const logoutBtn = document.getElementById('logout-btn');
    const userNameEl = document.getElementById('user-name');
    
    let currentAdminUser = null;

    // --- Helper Functions ---
    const showLoader = () => loader.classList.add('active');
    const hideLoader = () => loader.classList.remove('active');
    
    const showToast = (message, isError = false) => {
        toast.textContent = message;
        toast.className = isError ? 'toast show error' : 'toast show';
        setTimeout(() => {
            toast.className = 'toast';
        }, 3000);
    };

    const formatDate = (timestamp) => {
        if (!timestamp) return 'N/A';
        return new Date(timestamp.seconds * 1000).toLocaleString();
    };

    // --- Logout ---
    if (logoutBtn) {
        logoutBtn.onclick = () => {
            showLoader();
            auth.signOut()
                .then(() => {
                    window.location.href = '/index.html';
                })
                .catch(err => {
                    hideLoader();
                    showToast(err.message, true);
                });
        };
    }

    // --- Auth & Role Check ---
    auth.onAuthStateChanged(async (user) => {
        if (user) {
            showLoader();
            try {
                const userDoc = await db.collection('users').doc(user.uid).get();
                if (userDoc.exists && userDoc.data().role === 'admin') {
                    currentAdminUser = { uid: user.uid, ...userDoc.data() };
                    userNameEl.textContent = currentAdminUser.displayName || 'Admin';
                    initAdminPanel();
                } else {
                    // Not an admin, kick to dashboard
                    showToast('Access denied. You are not an admin.', true);
                    window.location.href = '/dashboard.html';
                }
            } catch (err) {
                showToast(err.message, true);
                window.location.href = '/index.html';
            } finally {
                hideLoader();
            }
        } else {
            // No user, kick to login
            window.location.href = '/index.html';
        }
    });
    
    // --- Initialize Admin Panel ---
    const initAdminPanel = () => {
        setupTabs();
        loadCategories();
        loadMatches();
        loadUsers();
        loadManageUsers();
        loadAddRequests();
        loadWithdrawRequests();
        loadSupportChats();
        loadSettings();
        
        // --- Event Listeners for Forms ---
        document.getElementById('create-match-form').addEventListener('submit', saveMatch);
        document.getElementById('create-category-form').addEventListener('submit', saveCategory);
        document.getElementById('settings-form').addEventListener('submit', saveSettings);
        document.getElementById('room-details-form').addEventListener('submit', saveRoomDetails);
        document.getElementById('results-form').addEventListener('submit', saveMatchResults);
        document.getElementById('ban-form').addEventListener('submit', confirmBanUser);
        document.getElementById('add-coins-form').addEventListener('submit', confirmAddCoins);
        document.getElementById('admin-chat-form').addEventListener('submit', adminSendChatMessage);

        // --- Other Listeners ---
        document.getElementById('show-create-match-form').addEventListener('click', () => {
            document.getElementById('match-form-title').textContent = 'Create Match';
            document.getElementById('create-match-form').reset();
            document.getElementById('match-id-input').value = '';
            document.getElementById('create-match-form').style.display = 'block';
            document.getElementById('cancel-edit-match').style.display = 'none';
        });
        
        document.getElementById('cancel-edit-match').addEventListener('click', () => {
            document.getElementById('create-match-form').style.display = 'none';
            document.getElementById('create-match-form').reset();
        });
        
        document.querySelectorAll('.btn-close-modal').forEach(btn => {
            btn.addEventListener('click', () => {
                btn.closest('.modal-overlay').classList.remove('active');
            });
        });
        
        document.getElementById('user-search').addEventListener('input', (e) => loadUsers(e.target.value));
        document.getElementById('manage-user-search').addEventListener('input', (e) => loadManageUsers(e.target.value));
    };
    
    // --- Tab Switching ---
    const setupTabs = () => {
        const tabs = document.querySelectorAll('.admin-tabs .tab-btn');
        const contents = document.querySelectorAll('.admin-tab-content');
        
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                
                contents.forEach(c => c.classList.remove('active'));
                document.getElementById(`${tab.dataset.tab}-tab`).classList.add('active');
            });
        });
    };

    // --- 1. Matches CRUD ---
    const saveMatch = (e) => {
        e.preventDefault();
        showLoader();

        const matchId = document.getElementById('match-id-input').value;
        const categorySelect = document.getElementById('match-category');
        const selectedCategoryId = categorySelect.value || '';
        const selectedCategoryName = selectedCategoryId
            ? (categorySelect.options[categorySelect.selectedIndex]?.textContent || '')
            : '';
        const matchData = {
            title: document.getElementById('match-title').value,
            description: document.getElementById('match-desc').value,
            categoryId: selectedCategoryId,
            category: selectedCategoryName,
            imageUrl: document.getElementById('match-image').value.trim(),
            entryFee: parseInt(document.getElementById('match-entry').value),
            perKill: parseInt(document.getElementById('match-perkill').value),
            reward: document.getElementById('match-reward').value,
            maxPlayers: parseInt(document.getElementById('match-maxplayers').value) || null,
        };

        let promise;
        if (matchId) {
            // Update
            promise = db.collection('matches').doc(matchId).update(matchData);
        } else {
            // Create
            matchData.status = 'upcoming'; // Default status
            matchData.players = [];
            matchData.createdAt = FieldValue.serverTimestamp();
            promise = db.collection('matches').add(matchData);
        }
        
        promise.then(() => {
            hideLoader();
            showToast('Match saved successfully!');
            document.getElementById('create-match-form').reset();
            document.getElementById('create-match-form').style.display = 'none';
        }).catch(err => {
            hideLoader();
            showToast(err.message, true);
        });
    };

    const loadMatches = () => {
        const listEl = document.getElementById('admin-matches-list');
        db.collection('matches').orderBy('createdAt', 'desc')
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  listEl.innerHTML = '<p>No matches found.</p>';
                  return;
              }
              let html = `
                  <table class="admin-table">
                      <thead>
                          <tr>
                              <th>Title</th>
                              <th>Category</th>
                              <th>Status</th>
                              <th>Entry</th>
                              <th>Players</th>
                              <th>Actions</th>
                          </tr>
                      </thead>
                      <tbody>
              `;
              snapshot.forEach(doc => {
                  const match = doc.data();
                  const id = doc.id;
                  html += `
                      <tr>
                          <td>${match.title}</td>
                          <td>${match.category || 'N/A'}</td>
                          <td><span class="match-status status-${match.status}">${match.status}</span></td>
                          <td>₹ ${match.entryFee}</td>
                          <td>${match.players.length}${match.maxPlayers ? (' / ' + match.maxPlayers) : ''}</td>
                          <td>
                              ${match.status === 'upcoming' ? `<button class="btn" onclick="openPlayersModal('${id}')">Players</button> <button class="btn btn-warning" onclick="window.adminActions.openRoomModal('${id}')">Set Room</button>` : ''}
                              ${match.status === 'ongoing' ? `<button class="btn btn-success" onclick="window.adminActions.updateMatchStatus('${id}', 'completed')">Set Completed</button>` : ''}
                              ${match.status === 'completed' ? `<button class="btn btn-gradient" onclick="window.adminActions.openResultsModal('${id}')">Update Results</button>` : ''}
                              <button class="btn" onclick="window.adminActions.editMatch('${id}')">Edit</button>
                              <button class="btn btn-danger" onclick="window.adminActions.deleteMatch('${id}')">Del</button>
                          </td>
                      </tr>
                  `;
              });
              html += '</tbody></table>';
              listEl.innerHTML = html;
          }, err => {
              listEl.innerHTML = '<p class="text-error">Could not load matches.</p>';
              console.error(err);
          });
    };
    
    const editMatch = (id) => {
        showLoader();
        db.collection('matches').doc(id).get().then(doc => {
            hideLoader();
            if (doc.exists) {
                const match = doc.data();
                document.getElementById('match-form-title').textContent = 'Edit Match';
                document.getElementById('match-id-input').value = id;
                document.getElementById('match-title').value = match.title;
                document.getElementById('match-desc').value = match.description;
                document.getElementById('match-category').value = match.categoryId || '';
                document.getElementById('match-image').value = match.imageUrl || '';
                document.getElementById('match-entry').value = match.entryFee;
                document.getElementById('match-perkill').value = match.perKill;
                document.getElementById('match-reward').value = match.reward;
                
                
                document.getElementById('match-maxplayers').value = (match.maxPlayers || '');
document.getElementById('create-match-form').style.display = 'block';
                document.getElementById('cancel-edit-match').style.display = 'inline-block';
                window.scrollTo(0, 0);
            }
        });
    };
    
    const deleteMatch = (id) => {
        if (!confirm('Are you sure you want to delete this match? This cannot be undone.')) return;
        showLoader();
        db.collection('matches').doc(id).delete()
          .then(() => {
              hideLoader();
              showToast('Match deleted.');
          })
          .catch(err => {
              hideLoader();
              showToast(err.message, true);
          });
    };
    
    const updateMatchStatus = (id, status) => {
        if (!confirm(`Set this match to ${status}?`)) return;
        showLoader();
        db.collection('matches').doc(id).update({ status: status })
          .then(() => {
              hideLoader();
              showToast(`Match set to ${status}.`);
          })
          .catch(err => {
              hideLoader();
              showToast(err.message, true);
          });
    };
    
    const openRoomModal = (id) => {
        document.getElementById('room-match-id').value = id;
        document.getElementById('room-details-form').reset();
        document.getElementById('room-details-modal').classList.add('active');
    };
    
    const saveRoomDetails = (e) => {
        e.preventDefault();
        showLoader();
        const id = document.getElementById('room-match-id').value;
        const roomId = document.getElementById('room-id').value;
        const roomPass = document.getElementById('room-pass').value;
        
        db.collection('matches').doc(id).update({
            roomId: roomId,
            roomPass: roomPass,
            status: 'ongoing'
        })
        .then(() => {
            hideLoader();
            document.getElementById('room-details-modal').classList.remove('active');
            showToast('Room details set, match is now ONGOING.');
        })
        .catch(err => {
            hideLoader();
            showToast(err.message, true);
        });
    };

    // --- Match Results Logic (CRITICAL) ---
    const openResultsModal = async (id) => {
        showLoader();
        document.getElementById('results-match-id').value = id;
        const listEl = document.getElementById('results-players-list');
        listEl.innerHTML = '<p>Loading players...</p>';
        document.getElementById('results-modal').classList.add('active');
        
        try {
            const matchDoc = await db.collection('matches').doc(id).get();
            if (!matchDoc.exists) {
                throw new Error('Match not found.');
            }
            const matchData = matchDoc.data();
            const playerUIDs = matchData.players;
            
            if (!playerUIDs || playerUIDs.length === 0) {
                listEl.innerHTML = '<p>No players joined this match.</p>';
                hideLoader();
                return;
            }

            // Fetch all player docs
            const playerPromises = playerUIDs.map(uid => db.collection('users').doc(uid).get());
            const playerDocs = await Promise.all(playerPromises);
            
            let html = `
                <table class="admin-table">
                    <thead>
                        <tr>
                            <th>Player Name</th>
                            <th>Game UID</th>
                            <th>Kills</th>
                            <th>Winnings (₹)</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            
            playerDocs.forEach(playerDoc => {
                if (playerDoc.exists) {
                    const player = playerDoc.data();
                    const uid = playerDoc.id;
                    // Find existing result if any
                    const existingResult = (matchData.results || []).find(r => r.uid === uid);
                    
                    html += `
                        <tr data-uid="${uid}" data-name="${player.displayName}">
                            <td>${player.displayName} (${player.email})</td>
                            <td>${player.gameUID || 'N/A'}</td>
                            <td><input type="number" class="result-kills" value="${existingResult?.kills || 0}" style="width: 80px;"></td>
                            <td><input type="number" class="result-prize" value="${existingResult?.prize || 0}" style="width: 80px;"></td>
                        </tr>
                    `;
                }
            });
            
            html += '</tbody></table>';
            listEl.innerHTML = html;
            hideLoader();
            
        } catch (err) {
            hideLoader();
            listEl.innerHTML = `<p class="text-error">${err.message}</p>`;
        }
    };
    
    const saveMatchResults = async (e) => {
        e.preventDefault();
        if (!confirm('Are you sure? This will distribute winnings to all players and cannot be easily undone.')) return;
        
        showLoader();
        
        const matchId = document.getElementById('results-match-id').value;
        const matchRef = db.collection('matches').doc(matchId);
        const playerRows = document.querySelectorAll('#results-players-list tbody tr');
        
        const resultsArray = [];
        const batch = db.batch();
        
        playerRows.forEach(row => {
            const uid = row.dataset.uid;
            const name = row.dataset.name;
            const kills = parseInt(row.querySelector('.result-kills').value) || 0;
            const prize = parseInt(row.querySelector('.result-prize').value) || 0;
            
            resultsArray.push({ uid, name, kills, prize });
            
            if (prize > 0) {
                // 1. Update user's wallet
                const userRef = db.collection('users').doc(uid);
                batch.update(userRef, {
                    'wallet.balance': FieldValue.increment(prize),
                    'wallet.winnings': FieldValue.increment(prize)
                });
                
                // 2. Create transaction log
                const transRef = db.collection('transactions').doc();
                batch.set(transRef, {
                    uid: uid,
                    type: 'winnings',
                    amount: prize,
                    matchId: matchId,
                    status: 'completed',
                    note: `Prize for match ${matchId}`,
                    createdAt: FieldValue.serverTimestamp()
                });
            }
        });
        
        // 3. Update the match doc with the results
        batch.update(matchRef, { results: resultsArray });
        
        try {
            await batch.commit();
            hideLoader();
            document.getElementById('results-modal').classList.remove('active');
            showToast('Results saved and winnings distributed!');
        } catch (err) {
            hideLoader();
            showToast(err.message, true);
        }
    };

    // --- 2. Users ---
    const loadUsers = (searchQuery = '') => {
        const listEl = document.getElementById('admin-users-list');
        listEl.innerHTML = '<p>Loading users...</p>';
        
        const query = db.collection('users');
        
        // This is a simple client-side filter.
        // For production, you'd use a search service like Algolia.
        query.onSnapshot(snapshot => {
            let html = `
                <table class="admin-table">
                    <thead>
                        <tr>
                            <th>Email</th>
                            <th>Name</th>
                            <th>Balance</th>
                            <th>Banned</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            const normalizedSearch = (searchQuery || '').trim().toLowerCase();
            const rows = [];

            let count = 0;
            snapshot.forEach(doc => {
                const user = doc.data();
                const id = doc.id;
                const email = (user.email || '').toString();
                const displayName = (user.displayName || 'N/A').toString();
                const wallet = user.wallet || {};
                const balance = Number.isFinite(wallet.balance) ? wallet.balance : 0;
                const banned = Boolean(user.banned);
                
                // Client-side search filter
                if (
                    normalizedSearch &&
                    !email.toLowerCase().includes(normalizedSearch) &&
                    !id.toLowerCase().includes(normalizedSearch)
                ) {
                    return;
                }
                count++;

                rows.push({
                    id,
                    email,
                    displayName,
                    balance,
                    banned
                });
            });

            rows.sort((a, b) => a.email.localeCompare(b.email));

            rows.forEach((row) => {
                html += `
                    <tr>
                        <td>${row.email || 'N/A'}</td>
                        <td>${row.displayName}</td>
                        <td>₹ ${row.balance}</td>
                        <td>${row.banned ? `<span class="text-error">Yes</span>` : 'No'}</td>
                        <td>
                            <button class="btn btn-warning" onclick="window.adminActions.openAddCoinsModal('${row.id}', '${row.email}')">Add Coins</button>
                            ${row.banned
                                ? `<button class="btn btn-success" onclick="window.adminActions.unbanUser('${row.id}')">Unban</button>`
                                : `<button class="btn btn-danger" onclick="window.adminActions.openBanModal('${row.id}', '${row.email}')">Ban</button>`
                            }
                        </td>
                    </tr>
                `;
            });
            html += '</tbody></table>';
            if (count === 0) {
                 listEl.innerHTML = '<p>No users found.</p>';
            } else {
                 listEl.innerHTML = html;
            }
        }, err => {
            listEl.innerHTML = '<p class="text-error">Could not load users.</p>';
            console.error(err);
        });
    };
    
    const openBanModal = (uid, email) => {
        document.getElementById('ban-uid').value = uid;
        document.getElementById('ban-user-email').textContent = email;
        document.getElementById('ban-form').reset();
        document.getElementById('ban-modal').classList.add('active');
    };
    
    const confirmBanUser = (e) => {
        e.preventDefault();
        const uid = document.getElementById('ban-uid').value;
        const reason = document.getElementById('ban-reason').value;
        
        showLoader();
        db.collection('users').doc(uid).update({
            banned: true,
            banReason: reason
        })
        .then(() => {
            hideLoader();
            document.getElementById('ban-modal').classList.remove('active');
            showToast('User has been banned.');
        })
        .catch(err => {
            hideLoader();
            showToast(err.message, true);
        });
    };
    
    const unbanUser = (uid) => {
        if (!confirm('Are you sure you want to unban this user?')) return;
        showLoader();
        db.collection('users').doc(uid).update({
            banned: false,
            banReason: ''
        })
        .then(() => {
            hideLoader();
            showToast('User has been unbanned.');
        })
        .catch(err => {
            hideLoader();
            showToast(err.message, true);
        });
    };
    
    const openAddCoinsModal = (uid, email) => {
        document.getElementById('add-coins-form').reset();
        document.getElementById('add-coins-uid').value = uid;
        document.getElementById('add-coins-user-email').textContent = email;
        document.getElementById('add-coins-modal').classList.add('active');
    };

    const confirmAddCoins = (e) => {
        e.preventDefault();
        const uid = (document.getElementById('add-coins-uid').value || '').trim();
        const amount = parseInt(document.getElementById('add-coins-amount').value);
        const type = document.getElementById('add-coins-type').value; // deposited, winnings, bonus
        const note = document.getElementById('add-coins-note').value;
        const allowedTypes = ['deposited', 'winnings', 'bonus'];

        if (!uid) {
            showToast('User not selected. Please reopen Add Coins modal.', true);
            return;
        }
        if (!allowedTypes.includes(type)) {
            showToast('Invalid wallet type selected.', true);
            return;
        }
        
        if (amount <= 0) {
            showToast('Amount must be positive.', true);
            return;
        }

        try {
            showLoader();
            const userRef = db.collection('users').doc(uid);
            const transRef = db.collection('transactions').doc();
            const batch = db.batch();

            // Update wallet
            batch.update(userRef, {
                [`wallet.${type}`]: FieldValue.increment(amount),
                'wallet.balance': FieldValue.increment(amount)
            });

            // Log transaction
            batch.set(transRef, {
                uid: uid,
                type: 'admin-add',
                amount: amount,
                status: 'completed',
                note: note,
                createdAt: FieldValue.serverTimestamp()
            });

            batch.commit().then(() => {
                hideLoader();
                document.getElementById('add-coins-modal').classList.remove('active');
                showToast('Coins added successfully.');
            }).catch(err => {
                hideLoader();
                showToast(err.message, true);
            });
        } catch (err) {
            hideLoader();
            showToast(err.message || 'Unable to add coins.', true);
        }
    };

    // --- 2a. Categories ---
    const loadCategories = () => {
        const listEl = document.getElementById('admin-categories-list');
        const categorySelect = document.getElementById('match-category');

        db.collection('categories').orderBy('name')
          .onSnapshot(snapshot => {
              let tableHtml = `
                  <table class="admin-table">
                      <thead>
                          <tr>
                              <th>Name</th>
                              <th>Image</th>
                              <th>Actions</th>
                          </tr>
                      </thead>
                      <tbody>
              `;
              categorySelect.innerHTML = '<option value="">Select Category</option>';

              if (snapshot.empty) {
                  listEl.innerHTML = '<p>No categories found.</p>';
                  return;
              }

              snapshot.forEach(doc => {
                  const category = doc.data() || {};
                  const id = doc.id;
                  const name = (category.name || '').toString();
                  const imageUrl = (category.imageUrl || '').toString();

                  if (name) {
                      categorySelect.innerHTML += `<option value="${id}">${name}</option>`;
                  }

                  tableHtml += `
                      <tr>
                          <td>${name || 'N/A'}</td>
                          <td>
                              ${imageUrl ? `<a href="${imageUrl}" target="_blank" rel="noopener noreferrer">View Image</a>` : 'N/A'}
                          </td>
                          <td>
                              <button class="btn btn-danger" onclick="window.adminActions.deleteCategory('${id}')">Delete</button>
                          </td>
                      </tr>
                  `;
              });
              tableHtml += '</tbody></table>';
              listEl.innerHTML = tableHtml;
          }, err => {
              listEl.innerHTML = '<p class="text-error">Could not load categories.</p>';
              console.error(err);
          });
    };

    const saveCategory = async (e) => {
        e.preventDefault();
        const name = document.getElementById('category-name').value.trim();
        const imageUrl = document.getElementById('category-image').value.trim();

        if (!name) {
            showToast('Category name is required.', true);
            return;
        }
        if (!imageUrl) {
            showToast('Category image link is required.', true);
            return;
        }

        showLoader();
        try {
            await db.collection('categories').add({
                name,
                imageUrl,
                createdAt: FieldValue.serverTimestamp()
            });
            hideLoader();
            showToast('Category created successfully.');
            document.getElementById('create-category-form').reset();
        } catch (err) {
            hideLoader();
            showToast(err.message, true);
        }
    };

    const deleteCategory = async (id) => {
        if (!confirm('Delete this category?')) return;
        showLoader();
        try {
            await db.collection('categories').doc(id).delete();
            hideLoader();
            showToast('Category deleted.');
        } catch (err) {
            hideLoader();
            showToast(err.message, true);
        }
    };

    // --- 2b. Manage User Roles ---
    const loadManageUsers = (searchQuery = '') => {
        const listEl = document.getElementById('manage-users-list');
        listEl.innerHTML = '<p>Loading users...</p>';

        const query = db.collection('users');
        query.onSnapshot(snapshot => {
            let html = `
                <table class="admin-table">
                    <thead>
                        <tr>
                            <th>Email</th>
                            <th>Name</th>
                            <th>Current Role</th>
                            <th>Set Role</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            const normalizedSearch = (searchQuery || '').trim().toLowerCase();
            const rows = [];
            const allowedRoles = ['user', 'staff', 'admin'];

            snapshot.forEach(doc => {
                const user = doc.data() || {};
                const id = doc.id;
                const email = (user.email || '').toString();
                const displayName = (user.displayName || 'N/A').toString();
                const currentRole = allowedRoles.includes(user.role) ? user.role : 'user';

                if (
                    normalizedSearch &&
                    !email.toLowerCase().includes(normalizedSearch) &&
                    !id.toLowerCase().includes(normalizedSearch)
                ) {
                    return;
                }

                rows.push({ id, email, displayName, currentRole });
            });

            rows.sort((a, b) => a.email.localeCompare(b.email));

            rows.forEach((row) => {
                html += `
                    <tr>
                        <td>${row.email || 'N/A'}</td>
                        <td>${row.displayName}</td>
                        <td><strong>${row.currentRole}</strong></td>
                        <td>
                            <select id="role-select-${row.id}" style="margin-right: 8px;">
                                <option value="user" ${row.currentRole === 'user' ? 'selected' : ''}>User</option>
                                <option value="staff" ${row.currentRole === 'staff' ? 'selected' : ''}>Staff</option>
                                <option value="admin" ${row.currentRole === 'admin' ? 'selected' : ''}>Admin</option>
                            </select>
                            <button class="btn btn-gradient" onclick="window.adminActions.updateUserRole('${row.id}')">Save</button>
                        </td>
                    </tr>
                `;
            });
            html += '</tbody></table>';

            if (rows.length === 0) {
                listEl.innerHTML = '<p>No users found.</p>';
            } else {
                listEl.innerHTML = html;
            }
        }, err => {
            listEl.innerHTML = '<p class="text-error">Could not load users.</p>';
            console.error(err);
        });
    };

    const updateUserRole = (uid) => {
        const roleSelect = document.getElementById(`role-select-${uid}`);
        const nextRole = roleSelect ? roleSelect.value : '';
        const allowedRoles = ['user', 'staff', 'admin'];

        if (!allowedRoles.includes(nextRole)) {
            showToast('Invalid role selected.', true);
            return;
        }
        if (!confirm(`Set this user role to "${nextRole}"?`)) return;

        showLoader();
        db.collection('users').doc(uid).update({ role: nextRole })
          .then(() => {
              hideLoader();
              showToast(`Role updated to ${nextRole}.`);
          })
          .catch(err => {
              hideLoader();
              showToast(err.message, true);
          });
    };

    // --- 3. Add Coin Requests ---
    const loadAddRequests = () => {
        const listEl = document.getElementById('admin-add-requests-list');
        db.collection('addRequests').where('status', '==', 'pending').orderBy('createdAt', 'desc')
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  listEl.innerHTML = '<p>No pending add coin requests.</p>';
                  return;
              }
              let html = `
                  <table class="admin-table">
                      <thead>
                          <tr>
                              <th>User</th>
                              <th>Amount</th>
                              <th>Trans. ID</th>
                              <th>Time</th>
                              <th>Actions</th>
                          </tr>
                      </thead>
                      <tbody>
              `;
              snapshot.forEach(doc => {
                  const req = doc.data();
                  const id = doc.id;
                  html += `
                      <tr>
                          <td>${req.email}</td>
                          <td>₹ ${req.amount}</td>
                          <td>${req.transactionId || 'N/A'}</td>
                          <td>${formatDate(req.createdAt)}</td>
                          <td>
                              <button class="btn btn-success" onclick="window.adminActions.approveAddRequest('${id}', '${req.uid}', ${req.amount})">Approve</button>
                              <button class="btn btn-danger" onclick="window.adminActions.rejectAddRequest('${id}')">Reject</button>
                          </td>
                      </tr>
                  `;
              });
              html += '</tbody></table>';
              listEl.innerHTML = html;
          }, err => {
              listEl.innerHTML = '<p class="text-error">Could not load requests.</p>';
              console.error(err);
          });
    };
    
    const approveAddRequest = (reqId, uid, amount) => {
        if (!confirm('Approve this request? This will add coins to the user wallet.')) return;
        showLoader();
        
        const userRef = db.collection('users').doc(uid);
        const reqRef = db.collection('addRequests').doc(reqId);
        const transRef = db.collection('transactions').doc();
        
        const batch = db.batch();
        
        // 1. Update user wallet
        batch.update(userRef, {
            'wallet.balance': FieldValue.increment(amount),
            'wallet.deposited': FieldValue.increment(amount)
        });
        
        // 2. Update request status
        batch.update(reqRef, { status: 'approved' });
        
        // 3. Log transaction
        batch.set(transRef, {
            uid: uid,
            type: 'deposit',
            amount: amount,
            status: 'completed',
            note: 'Approved add coin request',
            createdAt: FieldValue.serverTimestamp()
        });
        
        batch.commit().then(() => {
            hideLoader();
            showToast('Request approved.');
        }).catch(err => {
            hideLoader();
            showToast(err.message, true);
        });
    };
    
    const rejectAddRequest = (reqId) => {
        if (!confirm('Reject this request?')) return;
        showLoader();
        db.collection('addRequests').doc(reqId).update({ status: 'rejected' })
          .then(() => {
              hideLoader();
              showToast('Request rejected.');
          })
          .catch(err => {
              hideLoader();
              showToast(err.message, true);
          });
    };
    
    // --- 4. Withdraw Requests ---
    const loadWithdrawRequests = () => {
        const listEl = document.getElementById('admin-withdraw-requests-list');
        db.collection('withdrawRequests').where('status', '==', 'pending').orderBy('createdAt', 'desc')
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  listEl.innerHTML = '<p>No pending withdraw requests.</p>';
                  return;
              }
              let html = `
                  <table class="admin-table">
                      <thead>
                          <tr>
                              <th>User</th>
                              <th>Amount</th>
                              <th>UPI ID</th>
                              <th>Time</th>
                              <th>Actions</th>
                          </tr>
                      </thead>
                      <tbody>
              `;
              snapshot.forEach(doc => {
                  const req = doc.data();
                  const id = doc.id;
                  html += `
                      <tr>
                          <td>${req.email}</td>
                          <td>₹ ${req.amount}</td>
                          <td>${req.upiId}</td>
                          <td>${formatDate(req.createdAt)}</td>
                          <td>
                              <button class="btn btn-success" onclick="window.adminActions.approveWithdrawRequest('${id}', '${req.uid}', ${req.amount})">Approve</d>
                              <button class="btn btn-danger" onclick="window.adminActions.rejectWithdrawRequest('${id}')">Reject</d>
                          </td>
                      </tr>
                  `;
              });
              html += '</tbody></table>';
              listEl.innerHTML = html;
          }, err => {
              listEl.innerHTML = '<p class="text-error">Could not load requests.</p>';
              console.error(err);
          });
    };
    
    const approveWithdrawRequest = async (reqId, uid, amount) => {
        if (!confirm('Approve this withdraw? This will deduct from the user wallet.')) return;
        showLoader();
        
        const userRef = db.collection('users').doc(uid);
        const reqRef = db.collection('withdrawRequests').doc(reqId);
        const transRef = db.collection('transactions').doc();
        
        // Need to check winnings balance first
        try {
            const userDoc = await userRef.get();
            if (!userDoc.exists) throw new Error('User not found.');
            
            const userData = userDoc.data() || {};
            const wallet = userData.wallet || {};
            const winnings = Number.isFinite(wallet.winnings) ? wallet.winnings : 0;
            if (winnings < amount) {
                throw new Error('User has insufficient winnings balance. Rejecting.');
            }
            
            // Proceed with batch
            const batch = db.batch();
            
            // 1. Update user wallet
            batch.update(userRef, {
                'wallet.balance': FieldValue.increment(-amount),
                'wallet.winnings': FieldValue.increment(-amount)
            });
            
            // 2. Update request status
            batch.update(reqRef, { status: 'approved' });
            
            // 3. Log transaction
            batch.set(transRef, {
                uid: uid,
                type: 'withdraw',
                amount: -amount,
                status: 'completed',
                note: 'Approved withdraw request',
                createdAt: FieldValue.serverTimestamp()
            });
            
            await batch.commit();
            hideLoader();
            showToast('Withdraw approved.');
            
        } catch (err) {
            hideLoader();
            showToast(err.message, true);
            // If failed due to balance, reject it
            if (err.message.includes('insufficient')) {
                rejectWithdrawRequest(reqId);
            }
        }
    };
    
    const rejectWithdrawRequest = (reqId) => {
        if (!confirm('Reject this request?')) return;
        showLoader();
        db.collection('withdrawRequests').doc(reqId).update({ status: 'rejected' })
          .then(() => {
              hideLoader();
              showToast('Request rejected.');
          })
          .catch(err => {
              hideLoader();
              showToast(err.message, true);
          });
    };

    // --- 5. Support Chats ---
    let activeChatListener = null;

    const loadSupportChats = () => {
        const listEl = document.getElementById('support-chats-list');
        db.collection('support').orderBy('status').orderBy('lastMessage', 'desc')
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  listEl.innerHTML = '<p>No support chats.</p>';
                  return;
              }
              listEl.innerHTML = '';
              snapshot.forEach(doc => {
                  const chat = doc.data();
                  const id = doc.id;
                  listEl.innerHTML += `
                      <div class="chat-item ${chat.status === 'pending' ? 'text-warning' : ''}" 
                           onclick="window.adminActions.openChat('${id}', '${chat.userEmail}')">
                          <strong>${chat.userEmail}</strong>
                          <p>${chat.lastMessage.substring(0, 40)}...</p>
                      </div>
                  `;
              });
          }, err => {
              listEl.innerHTML = '<p class="text-error">Could not load chats.</p>';
              console.error(err);
          });
    };
    
    const openChat = (uid, email) => {
        document.getElementById('support-chat-window').style.display = 'flex';
        document.getElementById('chat-window-email').textContent = email;
        document.getElementById('admin-chat-uid').value = uid;
        
        const messagesEl = document.getElementById('admin-chat-messages');
        messagesEl.innerHTML = '<p>Loading messages...</p>';
        
        // Unsubscribe from old listener
        if (activeChatListener) {
            activeChatListener();
        }
        
        const chatDocRef = db.collection('support').doc(uid);
        
        // Listen for messages
        activeChatListener = chatDocRef.onSnapshot(doc => {
            if (doc.exists) {
                const chatData = doc.data();
                messagesEl.innerHTML = '';
                if (chatData.messages) {
                    chatData.messages.forEach(msg => {
                        messagesEl.innerHTML += `
                            <div class="chat-message ${msg.from}">
                                ${msg.text}
                                <span class="time">${formatDate(msg.time)}</span>
                            </div>
                        `;
                    });
                }
                messagesEl.scrollTop = messagesEl.scrollHeight;
                
                // Mark as read
                if (chatData.status === 'pending') {
                    chatDocRef.update({ status: 'read' });
                }
            }
        });
    };
    
    const adminSendChatMessage = (e) => {
        e.preventDefault();
        const uid = document.getElementById('admin-chat-uid').value;
        const text = document.getElementById('admin-chat-input').value;
        
        if (text.trim() === '' || !uid) return;
        
        const newMessage = {
            from: 'admin',
            text: text,
            time: new Date()
        };
        
        document.getElementById('admin-chat-input').value = '';
        
        db.collection('support').doc(uid).update({
            messages: FieldValue.arrayUnion(newMessage),
            status: 'read',
            lastMessage: text
        }).catch(err => {
            showToast(err.message, true);
        });
    };

    // --- 6. Settings ---
    const loadSettings = () => {
        db.collection('settings').doc('general').get()
          .then(doc => {
              if (doc.exists) {
                  const settings = doc.data();
                  document.getElementById('settings-qr').value = settings.qrUrl || '';
                  document.getElementById('settings-upi').value = settings.upiId || '';
                  document.getElementById('settings-bank').value = settings.bankInfo || '';
              }
          });
    };
    
    const saveSettings = (e) => {
        e.preventDefault();
        showLoader();
        
        const settings = {
            qrUrl: document.getElementById('settings-qr').value,
            upiId: document.getElementById('settings-upi').value,
            bankInfo: document.getElementById('settings-bank').value
        };
        
        db.collection('settings').doc('general').set(settings)
          .then(() => {
              hideLoader();
              showToast('Settings saved!');
          })
          .catch(err => {
              hideLoader();
              showToast(err.message, true);
          });
    };
    

    // --- Expose functions to global scope for HTML onclick ---
    window.adminActions = {
        editMatch,
        deleteMatch,
        updateMatchStatus,
        openRoomModal,
        openResultsModal,
        openBanModal,
        unbanUser,
        openAddCoinsModal,
        deleteCategory,
        updateUserRole,
        approveAddRequest,
        rejectAddRequest,
        approveWithdrawRequest,
        rejectWithdrawRequest,
        openChat
    };

});

// --- Players List (read-only) ---
async function openPlayersModal(matchId) {
  const modal = document.getElementById('players-modal');
  const listEl = document.getElementById('players-list');

  if (!modal || !listEl) {
    console.error('Players modal elements not found in DOM.');
    alert('Players modal is missing in admin.html');
    return;
  }

  listEl.innerHTML = '<p>Loading players...</p>';
  modal.classList.add('active');
  if (typeof showLoader === 'function') showLoader();

  try {
    const matchDoc = await db.collection('matches').doc(matchId).get();
    if (!matchDoc.exists) throw new Error('Match not found.');

    const match = matchDoc.data();
    const uids = Array.isArray(match.players) ? match.players : [];

    if (uids.length === 0) {
      listEl.innerHTML = '<p>No players joined this match.</p>';
      return;
    }

    const userGets = uids.map(uid => db.collection('users').doc(uid).get());
    const snaps = await Promise.all(userGets);

    let html = '<table class="admin-table"><thead><tr><th>Player Name</th><th>Game UID</th></tr></thead><tbody>';
    snaps.forEach(snap => {
      if (snap.exists) {
        const u = snap.data() || {};
        const name = (u.displayName || 'N/A').toString();
        const gameUID = (u.gameUID || 'N/A').toString();
        html += '<tr><td>' + name + '</td><td>' + gameUID + '</td></tr>';
      }
    });
    html += '</tbody></table>';

    listEl.innerHTML = html;
  } catch (err) {
    console.error(err);
    listEl.innerHTML = '<p class="text-error">' + err.message + '</p>';
  } finally {
    if (typeof hideLoader === 'function') hideLoader();
  }
}
// Close players modal on "Got it" click and overlay click
document.addEventListener('click', function(ev) {
  if (ev.target && ev.target.classList && ev.target.classList.contains('btn-close-modal')) {
    const pm = document.getElementById('players-modal');
    if (pm) pm.classList.remove('active');
  }
  if (ev.target && ev.target.id === 'players-modal') {
    ev.target.classList.remove('active');
  }
});
