import {firebaseConfig} from './firebase-config.js';
import {publicBoard,uid} from './engine.js';
export const configured=Boolean(firebaseConfig.apiKey&&firebaseConfig.projectId&&firebaseConfig.authDomain&&firebaseConfig.appId);
let db,auth,F,A,user=null;
const doc=(...p)=>F.doc(db,...p), col=(...p)=>F.collection(db,...p);
export async function init(onAuth){
  if(!configured)return;
  const base='https://www.gstatic.com/firebasejs/11.10.0/';
  const [app,authMod,fs]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
  A=authMod;F=fs;const instance=app.initializeApp(firebaseConfig);
  auth=A.getAuth(instance);db=F.getFirestore(instance);
  A.onAuthStateChanged(auth,u=>{user=u;onAuth(u)});
}
export async function login(email,password,signup){return signup?A.createUserWithEmailAndPassword(auth,email,password):A.signInWithEmailAndPassword(auth,email,password)}
export async function logout(){return A.signOut(auth)}
export async function resetPassword(email){return A.sendPasswordResetEmail(auth,email)}
export async function googleLogin(){return A.signInWithPopup(auth,new A.GoogleAuthProvider())}
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
export async function groupList(){
  const s=await F.getDocs(col('users',user.uid,'memberships'));const arr=[];
  for(const d of s.docs){try{const g=await F.getDoc(doc('groups',d.id));if(g.exists())arr.push({id:d.id,...g.data()})}catch{}}
  return arr;
}
export async function createGroup(name,nick){
  const gid=uid(),invite=code(),batch=F.writeBatch(db);
  batch.set(doc('groups',gid),{name,owner:user.uid,invite});
  batch.set(doc('invites',invite),{gid,owner:user.uid});
  batch.set(doc('groups',gid,'members',user.uid),{name:nick,invite:''});
  batch.set(doc('users',user.uid,'memberships',gid),{gid});
  await batch.commit();return gid;
}
export async function joinGroup(invite,nick){
  invite=invite.replace(/\s/g,'').toUpperCase();
  if(!/^[0-9A-F]{32}$/.test(invite))throw Error('올바른 초대 코드를 입력해 주세요.');
  const s=await F.getDoc(doc('invites',invite));if(!s.exists())throw Error('유효하지 않은 초대 코드입니다.');
  const gid=s.data().gid,batch=F.writeBatch(db);
  const ref=doc('groups',gid,'members',user.uid);
  // Updating an existing membership is also permitted only for its owner.
  batch.set(ref,{name:nick,invite});
  batch.set(doc('users',user.uid,'memberships',gid),{gid});
  await batch.commit();return gid;
}
export async function rotateInvite(gid,old){
  const invite=code(),batch=F.writeBatch(db);
  batch.delete(doc('invites',old));batch.set(doc('invites',invite),{gid,owner:user.uid});batch.update(doc('groups',gid),{invite});await batch.commit();
}
export async function renameGroup(gid,name){await F.updateDoc(doc('groups',gid),{name})}
export async function removeMember(gid,member){await F.deleteDoc(doc('groups',gid,'members',member))}
export async function leaveGroup(gid){const b=F.writeBatch(db);b.delete(doc('groups',gid,'members',user.uid));b.delete(doc('users',user.uid,'memberships',gid));await b.commit()}
const yearPath=(gid,y,...tail)=>['groups',gid,'years',String(y),...tail];
export function subscribe(gid,y,cb,err){
  const un=[];
  un.push(F.onSnapshot(doc('groups',gid),s=>cb('group',s.exists()?{id:gid,...s.data()}:null),err));
  un.push(F.onSnapshot(col('groups',gid,'members'),s=>cb('members',s.docs.map(d=>({id:d.id,...d.data()}))),err));
  for(const name of ['boards','posts','comments','reactions'])un.push(F.onSnapshot(col(...yearPath(gid,y,name)),s=>cb(name,s.docs.map(d=>({id:d.id,...d.data()}))),err));
  un.push(F.onSnapshot(doc('users',user.uid,'groups',gid,'years',String(y)),s=>cb('own',s.exists()?s.data().board:null,s.metadata.hasPendingWrites),err));
  return ()=>un.forEach(f=>f());
}
export async function getOwn(gid,y){const d=await F.getDoc(doc('users',user.uid,'groups',gid,'years',String(y)));return d.exists()?d.data().board:null}
export async function saveBoard(gid,board){
  const batch=F.writeBatch(db);
  batch.set(doc('users',user.uid,'groups',gid,'years',String(board.year)),{board});
  batch.set(doc(...yearPath(gid,board.year,'boards',user.uid)),publicBoard(board));
  batch.update(doc('groups',gid,'members',user.uid),{name:board.name});
  return batch.commit();
}
export async function post(gid,y,text,kind='일상',name='나'){
  return F.setDoc(doc(...yearPath(gid,y,'posts',uid())),{author:user.uid,name,text,kind,created:Date.now()});
}
export async function deletePost(gid,y,id){return F.deleteDoc(doc(...yearPath(gid,y,'posts',id)))}
export async function react(gid,y,postId,active){
  const r=doc(...yearPath(gid,y,'reactions',postId+'_'+user.uid));
  return active?F.deleteDoc(r):F.setDoc(r,{author:user.uid,postId});
}
export async function comment(gid,y,postId,text,name){return F.setDoc(doc(...yearPath(gid,y,'comments',uid())),{postId,author:user.uid,text,name,created:Date.now()})}
export async function deleteComment(gid,y,id){return F.deleteDoc(doc(...yearPath(gid,y,'comments',id)))}
