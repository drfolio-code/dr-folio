// Sustituto de public/vendor/libs.js para usar drugbody.js desde node (solo funciones puras: presGroup, presKind…)
const f = () => ({});
export const DOMPurify = { sanitize: (x) => x }, Timestamp = {}, browserLocalPersistence = {}, browserSessionPersistence = {};
export const clearIndexedDbPersistence = f, collection = f, connectAuthEmulator = f, connectFirestoreEmulator = f, deleteDoc = f, deleteField = f, doc = f,
  documentId = f, getAuth = f, getDoc = f, getDocs = f, getDocsFromCache = f, initializeApp = f, initializeFirestore = f, limit = f, memoryLocalCache = f,
  onAuthStateChanged = f, onSnapshot = f, orderBy = f, persistentLocalCache = f, persistentMultipleTabManager = f, query = f, runTransaction = f,
  sendPasswordResetEmail = f, serverTimestamp = f, setDoc = f, setPersistence = f, signInWithEmailAndPassword = f, signOut = f, startAfter = f,
  terminate = f, updateDoc = f, where = f, writeBatch = f;
