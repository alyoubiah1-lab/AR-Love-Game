import {initializeApp} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {getAuth,signInWithEmailAndPassword,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {getFirestore} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
const app=initializeApp({apiKey:"AIzaSyA6-VEKay1_TaXmzZcir8VH_qvk6x1I0gw",authDomain:"aub---rj.firebaseapp.com",projectId:"aub---rj",appId:"1:559743148103:web:1625fefb84656736949162"});
export const auth = getAuth(app), db = getFirestore(app);
export {signInWithEmailAndPassword,onAuthStateChanged,signOut};
