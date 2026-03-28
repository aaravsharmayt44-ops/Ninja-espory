document.addEventListener('DOMContentLoaded', () => {
    const DEFAULT_APP_LOGO = 'images/app-logo.webp';
    const DEFAULT_WALLET = {
        balance: 0,
        bonus: 0,
        deposited: 0,
        winnings: 0
    };
    // --- Global Elements ---
    const loader = document.getElementById('loader');
    const toast = document.getElementById('toast');
    const logoutBtn = document.getElementById('logout-btn');
    const userNameEl = document.getElementById('user-name');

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

    // --- Auth State Listener ---
    let categoriesUnsubscribe = null;

    auth.onAuthStateChanged(async (user) => {
        const currentPage = window.location.pathname;

        if (user) {
            if (currentPage.includes('index.html') || currentPage === '/') {
                // User is on login page, redirect
                showLoader();
                try {
                    const userDoc = await db.collection('users').doc(user.uid).get();
                    if (userDoc.exists && userDoc.data().role === 'admin') {
                        window.location.href = '/admin.html';
                    } else {
                        window.location.href = '/dashboard.html';
                    }
                } catch (err) {
                    hideLoader();
                    showToast(err.message, true);
                }
            } else {
                // User is on a protected page
                showLoader();
                try {
                    const userRef = db.collection('users').doc(user.uid);
                    const userDoc = await userRef.get();
                    let userData = userDoc.exists ? (userDoc.data() || {}) : null;

                    if (!userData) {
                        userData = {
                            displayName: '',
                            email: user.email || '',
                            role: 'user',
                            wallet: { ...DEFAULT_WALLET },
                            banned: false,
                            banReason: '',
                            createdAt: FieldValue.serverTimestamp()
                        };
                        await userRef.set(userData, { merge: true });
                    }

                    if (!userData.wallet || typeof userData.wallet !== 'object') {
                        userData.wallet = { ...DEFAULT_WALLET };
                    }

                    // 1. Ban Check
                    if (userData.banned) {
                        if (!currentPage.includes('banned.html')) {
                            window.location.href = '/banned.html';
                        }
                    } else if (currentPage.includes('banned.html')) {
                         window.location.href = '/dashboard.html';
                    }
                    
                    // 2. Set User Info
                    if (userNameEl) {
                        userNameEl.textContent = userData.displayName || 'User';
                    }

                    // 3. Page-Specific Logic
                    if (currentPage.includes('dashboard.html')) {
                        loadDashboardData(user.uid, userData);
                    } else if (currentPage.includes('upcoming.html')) {
                        loadFilteredMatches(user.uid, 'upcoming');
                    } else if (currentPage.includes('ongoing.html')) {
                        loadFilteredMatches(user.uid, 'ongoing');
                    } else if (currentPage.includes('completed.html')) {
                        loadFilteredMatches(user.uid, 'completed');
                    } else if (currentPage.includes('add-coin.html')) {
                        loadAddCoinPage(user.uid, user.email);
                    } else if (currentPage.includes('withdraw.html')) {
                        loadWithdrawPage(user.uid, userData);
                    } else if (currentPage.includes('transactions.html')) {
                        loadTransactions(user.uid);
                    } else if (currentPage.includes('chat.html')) {
                        initChat(user.uid);
                    } else if (currentPage.includes('banned.html')) {
                        document.getElementById('ban-reason').textContent = userData.banReason || 'No reason provided.';
                    }

                } catch (err) {
                    showToast(err.message, true);
                    console.error(err);
                } finally {
                    hideLoader();
                }
            }
        } else {
            // No user logged in
            if (!currentPage.includes('index.html') && currentPage !== '/') {
                window.location.href = '/index.html';
            }
        }
    });

    // --- Login/Register Logic (index.html) ---
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    
    if (loginForm && registerForm) {
        // Tab switching
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelector('.tab-btn.active').classList.remove('active');
                btn.classList.add('active');
                
                document.querySelector('.auth-form.active').classList.remove('active');
                document.getElementById(`${btn.dataset.tab}-form`).classList.add('active');
            });
        });
        
        // Login
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            showLoader();
            const email = document.getElementById('login-email').value;
            const pass = document.getElementById('login-password').value;
            
            auth.signInWithEmailAndPassword(email, pass)
                .then(userCredential => {
                    // Auth listener will handle redirect
                })
                .catch(err => {
                    hideLoader();
                    showToast(err.message, true);
                });
        });
        
        // Register
        registerForm.addEventListener('submit', (e) => {
            e.preventDefault();
            showLoader();
            const name = document.getElementById('reg-name').value;
            const email = document.getElementById('reg-email').value;
            const pass = document.getElementById('reg-password').value;
            
            auth.createUserWithEmailAndPassword(email, pass)
                .then(userCredential => {
                    const user = userCredential.user;
                    // Create user doc in Firestore
                    return db.collection('users').doc(user.uid).set({
                        displayName: name,
                        email: email,
                        wallet: {
                            balance: 0,
                            deposited: 0,
                            winnings: 0,
                            bonus: 0
                        },
                        gameUID: '',
                        banned: false,
                        banReason: '',
                        role: 'user', // Default role
                        createdAt: FieldValue.serverTimestamp()
                    });
                })
                .then(() => {
                    // Auth listener will handle redirect
                })
                .catch(err => {
                    hideLoader();
                    showToast(err.message, true);
                });
        });
    }

    const loadHomeCategories = () => {
        const listEl = document.getElementById('home-categories-list');
        if (!listEl) return;

        if (categoriesUnsubscribe) {
            categoriesUnsubscribe();
            categoriesUnsubscribe = null;
        }

        categoriesUnsubscribe = db.collection('categories').orderBy('name')
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  listEl.innerHTML = '<p>No categories available yet.</p>';
                  return;
              }

              listEl.innerHTML = '';
              snapshot.forEach(doc => {
                  const category = doc.data() || {};
                  const name = (category.name || 'Category').toString();
                  const imageUrl = (category.imageUrl || DEFAULT_APP_LOGO).toString();

                  listEl.innerHTML += `
                      <div class="card category-card">
                          <img src="${imageUrl}" alt="${name}">
                          <div class="category-name">${name}</div>
                      </div>
                  `;
              });
          }, err => {
              console.error(err);
              listEl.innerHTML = '<p class="text-error">Could not load categories.</p>';
          });
    };

    // --- Dashboard Logic (dashboard.html) ---
    const loadDashboardData = (uid, userData) => {
        loadHomeCategories();
        
        // 1. Load Wallet (LIVE: Deposited + Winnings + Bonus)
        db.collection('users').doc(uid).onSnapshot(snap => {
            const latest = snap.exists ? snap.data() : userData || {};
            const wallet = latest.wallet || {};
            const deposited = wallet.deposited || 0;
            const winnings = wallet.winnings || 0;
            const bonus = wallet.bonus || 0;
            const totalWallet = deposited + winnings + bonus; // ✅ Total = D + W + B

            const balEl = document.getElementById('wallet-balance');
            const depEl = document.getElementById('wallet-deposited');
            const winEl = document.getElementById('wallet-winnings');
            const bonEl = document.getElementById('wallet-bonus');

            if (balEl) balEl.textContent = `₹ ${totalWallet}`;
            if (depEl) depEl.textContent = `₹ ${deposited}`;
            if (winEl) winEl.textContent = `₹ ${winnings}`;
            if (bonEl) bonEl.textContent = `₹ ${bonus}`;
        });
        // 2. Load Joined Match Counts (As per your Hindi explanation)
        db.collection('matches')
          .where('players', 'array-contains', uid)
          .onSnapshot(snapshot => {
              let upcoming = 0;
              let ongoing = 0;
              let completed = 0;
              snapshot.forEach(doc => {
                  const match = doc.data();
                  if (match.status === 'upcoming') upcoming++;
                  else if (match.status === 'ongoing') ongoing++;
                  else if (match.status === 'completed') completed++;
              });
              document.getElementById('upcoming-count').textContent = upcoming;
              document.getElementById('ongoing-count').textContent = ongoing;
              document.getElementById('completed-count').textContent = completed;
          }, err => console.error(err));
        
        // 3. Game UID Form
        const uidForm = document.getElementById('uid-form');
        const uidInput = document.getElementById('game-uid');
        uidInput.value = userData.gameUID || '';
        uidForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const newUid = uidInput.value;
            showLoader();
            db.collection('users').doc(uid).update({ gameUID: newUid })
                .then(() => {
                    hideLoader();
                    showToast('Game UID saved!');
                })
                .catch(err => {
                    hideLoader();
                    showToast(err.message, true);
                });
        });
// comment add karo ya space change karo
// v5
        // 4. Load ALL Upcoming Matches (for joining)
        const matchesListEl = document.getElementById('matches-list');
        db.collection('matches')
          .where('status', '==', 'upcoming')
          .orderBy('createdAt', 'desc')
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  matchesListEl.innerHTML = '<p>No upcoming matches right now. Check back soon!</p>';
                  return;
              }
              matchesListEl.innerHTML = '';
              snapshot.forEach(doc => {
                  const match = doc.data();
                  const matchId = doc.id;
                  const isJoined = match.players && match.players.includes(uid);
                  
                  matchesListEl.innerHTML += `
                      <div class="card match-card">
                          <div class="match-header">
                              <h4>${match.title}</h4>
                              <span class="match-status status-upcoming">Upcoming</span>
                          </div>
                          <div class="match-body">
                              <p>${match.description}</p>
                              <div class="match-details">
                                  <div class="detail-item">
                                      <span>Entry Fee</span>
                                      <strong>₹ ${match.entryFee}</strong>
                                  </div>
                                  <div class="detail-item">
                                      <span>Per Kill</span>
                                      <strong>₹ ${match.perKill}</strong>
                                  </div>
                                  <div class="detail-item">
                                      <span>Prize Pool</span>
                                      <strong>${match.reward}</strong>
                                  </div>
                              
            ${(() => {
                const joined = (match.players && match.players.length) || 0;
                const max = match.maxPlayers || null;
                if (!max) return '';
                const pct = Math.min(100, Math.round((joined / max) * 100));
                const full = joined >= max;
                const barBg = full ? '#ff4d4d' : '#4caf50';
                return `
                    <div class="progress-wrap" style="margin-top:12px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12px;opacity:.85;">
                            <span>Spots</span>
                            <span>${joined} / ${max}${full ? ' • Full' : ''}</span>
                        </div>
                        <div style="width:100%;height:10px;background:#2a335a;border-radius:999px;overflow:hidden;">
                            <div style="width:${pct}%;height:100%;background:${barBg};transition:width .3s ease;"></div>
                        </div>
                    </div>
                `;
            })()}
        </div>
        <div class="match-footer">
                              ${(() => {const max = match.maxPlayers || null;const joinedCount = (match.players && match.players.length) || 0;const full = max ? (joinedCount >= max) : false;if (isJoined) return '<span class="text-success">Joined</span>';if (full) return '<span class="text-error">Full</span>';return `<button class="btn btn-gradient btn-join" data-id="${matchId}" data-fee="${match.entryFee}">Join Now</button>`;})()}
                              }
                          </div>
                      </div>
                  `;
              });
              
              // Add join button listeners
              document.querySelectorAll('.btn-join').forEach(btn => {
                  btn.addEventListener('click', (e) => {
                      const id = e.target.dataset.id;
                      const fee = parseInt(e.target.dataset.fee);
                      joinMatch(uid, userData, id, fee);
                  });
              });
              
          }, err => {
              console.error(err);
              matchesListEl.innerHTML = '<p class="text-error">Could not load matches.</p>';
          });
    };
    
// --- Join Match Logic (fixed: cut from deposited first, then winnings; keep balance in sync) ---
const joinMatch = async (uid, userData, matchId, entryFee) => {
  // Quick client-side check (exclude bonus for joining)
  const quickAvailable = (userData.wallet?.deposited || 0) + (userData.wallet?.winnings || 0);
  if (quickAvailable < entryFee) {
    showToast('Insufficient balance. Please add coins.', true);
    return;
  }

  if (!confirm(`Confirm to join match? ₹${entryFee} will be deducted.`)) return;

  showLoader();
  const userRef = db.collection('users').doc(uid);
  const matchRef = db.collection('matches').doc(matchId);
  const transRef = db.collection('transactions').doc();

  try {
    await db.runTransaction(async (t) => {
      const [userSnap, matchSnap] = await Promise.all([t.get(userRef), t.get(matchRef)]);
      if (!matchSnap.exists) throw new Error('Match no longer exists.');
      const match = matchSnap.data();
      const currentPlayers = Array.isArray(match.players) ? match.players : [];
      const max = match.maxPlayers || null;

      // Already joined?
      if (currentPlayers.includes(uid)) throw new Error('You have already joined this match.');
      // Capacity check
      if (max && currentPlayers.length >= max) throw new Error('This match is full.');

      // Fresh wallet from server
      if (!userSnap.exists) throw new Error('User not found.');
      const w = userSnap.data().wallet || { deposited: 0, winnings: 0, balance: 0, bonus: 0 };

      // For joining we allow only deposited + winnings (no bonus)
      const availableForJoin = (w.deposited || 0) + (w.winnings || 0);
      if (availableForJoin < entryFee) throw new Error('Insufficient balance.');

      // How much to cut from each bucket
      const cutFromDeposited = Math.min(entryFee, w.deposited || 0);
      const remaining = entryFee - cutFromDeposited;
      const cutFromWinnings = remaining > 0 ? remaining : 0;

      // 1) Deduct totals and buckets (keep admin view in sync)
      const updates = {
        'wallet.balance': FieldValue.increment(-entryFee),
        'wallet.deposited': FieldValue.increment(-cutFromDeposited),
      };
      if (cutFromWinnings > 0) {
        updates['wallet.winnings'] = FieldValue.increment(-cutFromWinnings);
      }
      t.update(userRef, updates);

      // 2) Add player to match
      t.update(matchRef, { players: FieldValue.arrayUnion(uid) });

      // 3) Log transaction
      t.set(transRef, {
        uid,
        type: 'join',
        amount: -entryFee,
        matchId,
        status: 'completed',
        note: `Joined match (₹${entryFee}: -₹${cutFromDeposited} dep, -₹${cutFromWinnings} win)`,
        createdAt: FieldValue.serverTimestamp()
      });
    });

    hideLoader();
    showToast('Successfully joined match!');
    // Refresh local userData lightly
    userRef.get().then((updated) => loadDashboardData(uid, updated.data()));
  } catch (err) {
    hideLoader();
    showToast(err.message, true);
  }
};

    // --- Filtered Matches Logic (upcoming/ongoing/completed.html) ---
    const loadFilteredMatches = (uid, status) => {
        const listEl = document.getElementById(`${status}-matches-list`);
        if (!listEl) return;
        
        db.collection('matches')
          .where('status', '==', status)
          .where('players', 'array-contains', uid)
          .orderBy('createdAt', 'desc')
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  listEl.innerHTML = `<p>You have no ${status} matches.</p>`;
                  return;
              }
              listEl.innerHTML = '';
              snapshot.forEach(doc => {
                  const match = doc.data();
                  let extraHtml = '';
                  
                  if (status === 'ongoing') {
                      extraHtml = `
                          <div class="room-details">
                              <div class="detail-item">
                                  <span>Room ID</span>
                                  <strong>${match.roomId || 'Not set'}</strong>
                              </div>
                              <div class="detail-item">
                                  <span>Password</span>
                                  <strong>${match.roomPass || 'Not set'}</strong>
                              </div>
                          </div>
                      `;
                  } else if (status === 'completed') {
                      if (match.results && match.results.length > 0) {
                          // Sort results by kills (descending)
                          match.results.sort((a, b) => b.kills - a.kills);
                          
                          extraHtml = '<div class="table-container"><table class="results-table">';
                          extraHtml += '<thead><tr><th>Rank</th><th>Name</th><th>Kills</th><th>Prize</th></tr></thead><tbody>';
                          match.results.forEach((player, index) => {
                              extraHtml += `
                                  <tr ${player.uid === uid ? 'style="background: #1a2340;"' : ''}>
                                      <td class="rank">#${index + 1}</td>
                                      <td>${player.name}</td>
                                      <td>${player.kills}</td>
                                      <td class="prize">₹ ${player.prize}</td>
                                  </tr>
                              `;
                          });
                          extraHtml += '</tbody></table></div>';
                      } else {
                          extraHtml = '<p>Results are being prepared...</p>';
                      }
                  }
                  
                  listEl.innerHTML += `
                      <div class="card match-card">
                          <div class="match-header">
                              <h4>${match.title}</h4>
                              <span class="match-status status-${status}">${status}</span>
                          </div>
                          <div class="match-body">
                              <p>${match.description}</p>
                              <div class="match-details">
                                  <div class="detail-item">
                                      <span>Entry Fee</span>
                                      <strong>₹ ${match.entryFee}</strong>
                                  </div>
                                  <div class="detail-item">
                                      <span>Per Kill</span>
                                      <strong>₹ ${match.perKill}</strong>
                                  </div>
                                  <div class="detail-item">
                                      <span>Prize Pool</span>
                                      <strong>${match.reward}</strong>
                                  </div>
                              </div>
                              ${extraHtml}
                          </div>
                      </div>
                  `;
              });
          }, err => {
              console.error(err);
              listEl.innerHTML = '<p class="text-error">Could not load matches.</p>';
          });
    };

    // --- Add Coin Logic (add-coin.html) ---
    const loadAddCoinPage = (uid, email) => {
        // Load admin settings
        db.collection('settings').doc('general').get()
          .then(doc => {
              if (doc.exists) {
                  const settings = doc.data();
                  document.getElementById('qr-code-img').src = settings.qrUrl || DEFAULT_APP_LOGO;
                  document.getElementById('upi-id-text').textContent = settings.upiId || 'Not set';
                  document.getElementById('bank-info-text').textContent = settings.bankInfo || 'Not set';
              }
          });
          
        // Form submission
        const addCoinForm = document.getElementById('add-coin-form');
        if (!addCoinForm) return;
        addCoinForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const amount = parseInt(document.getElementById('add-amount').value, 10);
            const transId = document.getElementById('transaction-id').value;
            
            if (!Number.isFinite(amount) || amount <= 0) {
                showToast('Please enter a valid amount', true);
                return;
            }
            
            showLoader();
            db.collection('addRequests').add({
                uid: uid,
                email: email,
                amount: amount,
                transactionId: transId,
                status: 'pending',
                createdAt: FieldValue.serverTimestamp()
            })
            .then(() => {
                hideLoader();
                showToast('Request submitted! Admin will verify soon.');
                addCoinForm.reset();
            })
            .catch(err => {
                hideLoader();
                showToast(err.message, true);
            });
        });
    };

    // --- Withdraw Logic (withdraw.html) ---
    const loadWithdrawPage = (uid, userData) => {
        const winningBalanceEl = document.getElementById('winning-balance');
        const wallet = (userData && userData.wallet) || DEFAULT_WALLET;
        let winningBalance = Number.isFinite(wallet.winnings) ? wallet.winnings : 0;
        winningBalanceEl.textContent = `₹ ${winningBalance}`;
        
        const withdrawForm = document.getElementById('withdraw-form');
        if (!withdrawForm) return;
        db.collection('users').doc(uid).onSnapshot((snap) => {
            if (!snap.exists) return;
            const liveWallet = (snap.data() && snap.data().wallet) || {};
            winningBalance = Number.isFinite(liveWallet.winnings) ? liveWallet.winnings : 0;
            winningBalanceEl.textContent = `₹ ${winningBalance}`;
        });

        withdrawForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const amount = parseInt(document.getElementById('withdraw-amount').value, 10);
            const upiId = document.getElementById('withdraw-upi').value;
            
            if (!Number.isFinite(amount) || amount <= 0) {
                showToast('Please enter a valid amount', true);
                return;
            }
            if (amount > winningBalance) {
                showToast('Insufficient winning balance.', true);
                return;
            }
            
            showLoader();
            db.collection('withdrawRequests').add({
                uid: uid,
                email: userData.email,
                amount: amount,
                upiId: upiId,
                status: 'pending',
                createdAt: FieldValue.serverTimestamp()
            })
            .then(() => {
                hideLoader();
                showToast('Withdraw request submitted!');
                withdrawForm.reset();
            })
            .catch(err => {
                hideLoader();
                showToast(err.message, true);
            });
        });
    };
    
    // --- Transactions Logic (transactions.html) ---
    const loadTransactions = (uid) => {
        const listEl = document.getElementById('transactions-list');
        
        db.collection('transactions')
          .where('uid', '==', uid)
          .orderBy('createdAt', 'desc')
          .limit(50)
          .onSnapshot(snapshot => {
              if (snapshot.empty) {
                  listEl.innerHTML = '<p>You have no transactions.</p>';
                  return;
              }
              listEl.innerHTML = '';
              snapshot.forEach(doc => {
                  const trans = doc.data();
                  const isDebit = trans.amount < 0;
                  const typeClass = isDebit ? 'debit' : 'credit';
                  const statusClass = trans.status === 'pending' ? 'pending' : '';
                  
                  listEl.innerHTML += `
                      <div class="transaction-item ${typeClass} ${statusClass}">
                          <div class="trans-details">
                              <p>${trans.note || trans.type}</p>
                              <span>${formatDate(trans.createdAt)}</span>
                          </div>
                          <div class="trans-amount ${typeClass}">
                              ${isDebit ? '' : '+'}₹ ${Math.abs(trans.amount)}
                          </div>
                      </div>
                  `;
              });
          }, err => {
              console.error(err);
              listEl.innerHTML = '<p class="text-error">Could not load transactions.</p>';
          });
    };

    // --- Chat Logic (chat.html) ---
    const initChat = (uid) => {
        const messagesEl = document.getElementById('chat-messages');
        const chatForm = document.getElementById('chat-form');
        const messageInput = document.getElementById('chat-message-input');
        
        const chatDocRef = db.collection('support').doc(uid);
        
        // Listen for messages
        chatDocRef.onSnapshot(doc => {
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
                // Scroll to bottom
                messagesEl.scrollTop = messagesEl.scrollHeight;
            } else {
                messagesEl.innerHTML = '<p>Send a message to start chatting with support.</p>';
            }
        });
        
        // Send message
        chatForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const text = messageInput.value;
            if (text.trim() === '') return;
            
            const newMessage = {
                from: 'user',
                text: text,
                time: new Date() // Will be converted by Firestore
            };
            
            messageInput.value = '';
            
            chatDocRef.set({
                messages: FieldValue.arrayUnion(newMessage),
                status: 'pending',
                lastMessage: text,
                uid: uid,
                userEmail: auth.currentUser.email
            }, { merge: true })
            .catch(err => {
                showToast(err.message, true);
                messageInput.value = text; // Put text back
            });
        });
    };

});

// end of file
function createWar() {
    alert("War Created Successfully 🔥");

    // Example Firebase save (optional)
    db.collection("wars").add({
        createdAt: new Date(),
        price: 30,
        status: "open"
    })
    .then(() => {
        console.log("War saved");
    })
    .catch((err) => {
        console.error(err);
    });
}
