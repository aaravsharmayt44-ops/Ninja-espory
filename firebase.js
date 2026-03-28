const firebaseConfig = {
  apiKey: "AIzaSyA0c0UdbiE0DdBNhHbox9_1e8qPhMIKgrw",
  authDomain: "oul-esport-tournament.firebaseapp.com",
  databaseURL: "https://oul-esport-tournament-default-rtdb.firebaseio.com",
  projectId: "oul-esport-tournament",
  storageBucket: "oul-esport-tournament.firebasestorage.app",
  messagingSenderId: "533381302946",
  appId: "1:533381302946:web:92c9e32b4f10dc252065fb",
  measurementId: "G-4B9CZM3K82"
};

// ✅ Firebase v8 initialize
firebase.initializeApp(firebaseConfig);

// ✅ Auth & Firestore use ke liye
const auth = firebase.auth();
const db = firebase.firestore();