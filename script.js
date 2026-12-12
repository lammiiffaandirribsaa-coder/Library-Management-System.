let books=JSON.parse(localStorage.getItem('library_books'))||[],members=JSON.parse(localStorage.getItem('library_members'))||[],transactions=JSON.parse(localStorage.getItem('library_transactions'))||[],memberAccounts=JSON.parse(localStorage.getItem('library_member_accounts'))||[],libraryActivityLog=JSON.parse(localStorage.getItem('library_activity_log'))||[],currentMember=null;
const DEFAULT_ADMIN={username:'admin',password:'Admin@123'},RECOVERY_CODE='246810',MEMBER_BOOK_LIMIT=3,LOAN_PERIOD_DAYS=14,LIB_FINE_PER_DAY=5,MS_DAY=864e5;
const $=id=>document.getElementById(id);
const todayISO=()=>new Date().toISOString().slice(0,10);
const setText=(id,v)=>{const e=$(id);if(e)e.textContent=v};
const setValue=(id,v)=>{const e=$(id);if(e)e.value=v??''};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const addDays=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
const readFile=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(f)});
const isReturned=l=>transactions.some(t=>t.type==='Return'&&Number(t.bookId)===Number(l.bookId)&&Number(t.memberId)===Number(l.memberId)&&new Date(t.date)>=new Date(l.date));
const getActiveIssues=()=>transactions.filter(t=>t.type==='Issue'&&!isReturned(t));
const getDue=l=>l.dueDate||addDays(l.date,LOAN_PERIOD_DAYS);
const daysLate=d=>{const t=new Date();t.setHours(0,0,0,0);return Math.max(0,Math.floor((t-new Date(d+'T00:00:00'))/MS_DAY))};
const daysBetween=(a,b)=>Math.max(0,Math.floor((new Date(a+'T00:00:00')-new Date(b+'T00:00:00'))/MS_DAY));
const calcFine=l=>daysLate(getDue(l))*LIB_FINE_PER_DAY;
const pwError=(p,c)=>p.length<8?'Password must be at least 8 characters.':p!==c?'Passwords do not match.':'';
const saveData=()=>{localStorage.setItem('library_books',JSON.stringify(books));localStorage.setItem('library_members',JSON.stringify(members));localStorage.setItem('library_transactions',JSON.stringify(transactions));localStorage.setItem('library_member_accounts',JSON.stringify(memberAccounts))};
const addLog=m=>{libraryActivityLog=[{time:new Date().toLocaleString(),message:String(m)},...libraryActivityLog].slice(0,250);localStorage.setItem('library_activity_log',JSON.stringify(libraryActivityLog))};
const refreshAll=()=>{saveData();renderBooks();renderMembers();renderTransactions();populateDropdowns();updateDashboard();refreshAllFeaturePanels()};
const activeForBook=id=>{const m=new Map();transactions.forEach(t=>{if(Number(t.bookId)!==Number(id))return;const k=String(t.memberId);if(t.type==='Issue')m.set(k,t);if(t.type==='Return')m.delete(k)});return[...m.values()]};
const activeForMember=id=>{const m=new Map();transactions.forEach(t=>{if(Number(t.memberId)!==Number(id))return;const k=String(t.bookId);if(t.type==='Issue')m.set(k,t);if(t.type==='Return')m.delete(k)});return[...m.values()]};
const totalCopiesOf=b=>Math.max(1,Number(b.quantity)||1);
const availCopies=b=>b?Math.max(0,totalCopiesOf(b)-activeForBook(b.id).length):0;
const totalCopies=()=>books.reduce((s,b)=>s+totalCopiesOf(b),0);
const getAdmin=()=>JSON.parse(localStorage.getItem('library_admin'))||DEFAULT_ADMIN;

document.addEventListener('DOMContentLoaded',()=>{
if($('transaction-date'))$('transaction-date').valueAsDate=new Date();
document.querySelector('header')?.classList.add('auth-hidden');
document.querySelector('main')?.classList.add('auth-hidden');
document.querySelectorAll('.modal').forEach(m=>m.classList.add('auth-hidden'));
refreshAll();
$('loginForm')?.addEventListener('submit',e=>{e.preventDefault();const a=getAdmin();if($('loginUsername').value.trim()===a.username&&$('loginPassword').value===a.password)login();else setText('loginError','Incorrect username or password.')});
$('memberSignUpForm')?.addEventListener('submit',memberSignUp);
$('memberLoginForm')?.addEventListener('submit',memberLogin);
$('memberResetForm')?.addEventListener('submit',memberResetPassword);
$('resetForm')?.addEventListener('submit',adminResetPassword);
$('bookForm')?.addEventListener('submit',addBook);
$('memberForm')?.addEventListener('submit',addMember);
});

function showSection(id){document.querySelectorAll('.content-section').forEach(s=>s.classList.remove('active'));$(id)?.classList.add('active');if(['reports','notifications','activity','backup','dashboard'].includes(id))refreshAllFeaturePanels()}
function openModal(id){const e=$(id);if(e)e.style.display='flex'}
function closeModal(id){const e=$(id);if(e)e.style.display='none'}
window.onclick=e=>{if(e.target.classList.contains('modal'))e.target.style.display='none'};

async function addBook(e){
e.preventDefault();
const g=id=>$(id).value.trim();
const title=g('bookTitle'),category=g('bookCategory'),quantity=Math.max(1,parseInt($('bookQuantity').value,10)||1);
const data={title,author:g('bookAuthor'),isbn:g('bookISBN'),category,publisher:g('bookPublisher'),publicationYear:g('bookYear'),quantity,shelfNumber:g('bookShelf'),language:g('bookLanguage'),description:g('bookDescription')};
if(!title||!category){alert('Please enter the Book Name and Category.');return}
let file=null;
const f=$('bookFile')?.files?.[0];
if(f){
if(!['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(f.type)&&!/\.(pdf|doc|docx)$/i.test(f.name)){alert('Please select only a PDF, DOC, or DOCX file.');return}
if(f.size>1048576){alert('The selected file is larger than 1 MB.');return}
try{file={fileData:await readFile(f),fileName:f.name,fileType:f.type||'application/octet-stream'}}catch{alert('The book file could not be read.');return}
}
const editId=$('editBookId').value;
if(editId){
const ex=books.find(b=>String(b.id)===String(editId));
if(!ex){alert('Book record was not found.');return}
const borrowed=activeForBook(ex.id).length;
if(quantity<borrowed){alert('Quantity cannot be less than borrowed copies.');return}
Object.assign(ex,data,file??{});
ex.availableCopies=quantity-borrowed;
ex.status=ex.availableCopies>0?'Available':'Issued';
addLog('Admin edited book: '+title);
}else{
books.push({id:Date.now(),...data,availableCopies:quantity,status:'Available',...(file??{fileData:'',fileName:'',fileType:''})});
addLog('Admin added book: '+title);
}
refreshAll();
$('bookForm').reset();
$('editBookId').value='';
setText('bookModalTitle','Add New Book');
setText('saveBookButton','Save Book');
closeModal('bookModal');
}

function renderBooks(){
const t=$('books-table-body');if(!t)return;
const q=($('adminBookSearch')?.value||'').trim().toLowerCase(),st=$('adminBookStatus')?.value||'';
const list=books.filter(b=>[b.title,b.author,b.isbn,b.category,b.publisher].some(v=>String(v||'').toLowerCase().includes(q))&&(!st||b.status===st));
t.innerHTML='';
if(!list.length){t.innerHTML='<tr><td colspan="7" style="text-align:center;">No books found.</td></tr>';return}
list.forEach(b=>{
const a=availCopies(b),tot=totalCopiesOf(b);
b.availableCopies=a;b.status=a>0?'Available':'Issued';
const r=document.createElement('tr');
r.innerHTML=`<td>${b.id}</td><td>${esc(b.title)}</td><td>${esc(b.author||'')}</td><td>${esc(b.isbn||'')}</td><td style="color:${a>0?'green':'red'};font-weight:bold;">${b.status} (${a}/${tot} copies)</td><td>${b.fileData?`<a href="${b.fileData}" download="${esc(b.fileName||'book-file')}">Download</a>`:'No file'}</td><td><button class="btn-primary" onclick="openEditBook(${Number(b.id)})">Edit</button> <button class="btn-delete" onclick="deleteBook(${Number(b.id)})">Delete</button></td>`;
t.appendChild(r);
});
}

function openEditBook(id){
const b=books.find(x=>Number(x.id)===Number(id));
if(!b){alert('Book not found.');return}
$('bookForm').reset();
const map={editBookId:b.id,bookTitle:b.title,bookAuthor:b.author,bookISBN:b.isbn,bookCategory:b.category,bookPublisher:b.publisher,bookYear:b.publicationYear,bookQuantity:b.quantity||1,bookShelf:b.shelfNumber,bookLanguage:b.language,bookDescription:b.description};
Object.entries(map).forEach(([k,v])=>setValue(k,v));
setText('bookModalTitle','Edit Book');
setText('saveBookButton','Update Book');
openModal('bookModal');
}

function deleteBook(id){
if(activeForBook(id).length){alert('Cannot delete a book that is currently borrowed.');return}
if(!confirm('Are you sure you want to delete this book?'))return;
books=books.filter(b=>Number(b.id)!==Number(id));
addLog('Admin deleted a book.');
refreshAll();
}

function addMember(e){
e.preventDefault();
const n=$('memberName').value.trim(),em=$('memberEmail').value.trim(),p=$('memberPhone').value.trim();
if(!n||!em||!p){alert('Please fill all fields.');return}
if(members.some(m=>m.email.toLowerCase()===em.toLowerCase())){alert('This email is already registered.');return}
members.push({id:Date.now(),name:n,email:em,phone:p,joined:new Date().toLocaleDateString()});
addLog('Admin added member: '+n);
refreshAll();
$('memberForm').reset();
closeModal('memberModal');
}

function renderMembers(){
const t=$('members-table-body');if(!t)return;
const q=($('adminMemberSearch')?.value||'').trim().toLowerCase();
const list=members.filter(m=>[m.name,m.email,m.phone].some(v=>String(v||'').toLowerCase().includes(q)));
t.innerHTML='';
if(!list.length){t.innerHTML='<tr><td colspan="6" style="text-align:center;">No members found.</td></tr>';return}
list.forEach(m=>{
const r=document.createElement('tr');
r.innerHTML=`<td>${m.id}</td><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${esc(m.phone)}</td><td>${esc(m.joined)}</td><td><button class="btn-delete" onclick="deleteMember(${Number(m.id)})">Delete</button></td>`;
t.appendChild(r);
});
}

function deleteMember(id){
if(activeForMember(id).length){alert('This member has borrowed books. Return them before deleting.');return}
if(!confirm('Are you sure you want to delete this member?'))return;
members=members.filter(m=>Number(m.id)!==Number(id));
memberAccounts=memberAccounts.filter(a=>Number(a.memberId)!==Number(id));
addLog('Admin deleted a member.');
refreshAll();
}

function renderTransactions(){
const t=$('transactions-table-body');if(!t)return;
t.innerHTML='';
if(!transactions.length){t.innerHTML='<tr><td colspan="4" style="text-align:center;">No transactions yet.</td></tr>';return}
[...transactions].reverse().forEach(x=>{
const r=document.createElement('tr');
r.innerHTML=`<td>${esc(x.bookTitle)}</td><td>${esc(x.memberName)}</td><td>${esc(x.date)}</td><td>${esc(x.type)}</td>`;
t.appendChild(r);
});
}

function populateDropdowns(){
const bs=$('transaction-book'),ms=$('transaction-member');
if(bs){bs.innerHTML='<option value="">-- Choose Book --</option>';books.forEach(b=>bs.appendChild(new Option(`${b.title} — ${b.author||'Unknown'} (${availCopies(b)} available)`,b.id)))}
if(ms){ms.innerHTML='<option value="">-- Choose Member --</option>';members.forEach(m=>ms.appendChild(new Option(m.name,m.id)))}
}

function issueBook(){
const bId=Number($('transaction-book').value),mId=Number($('transaction-member').value),d=$('transaction-date').value;
const b=books.find(x=>Number(x.id)===bId),m=members.find(x=>Number(x.id)===mId);
if(!b||!m||!d){alert('Please select a book, member and date.');return}
if(availCopies(b)<1){alert('No copy of this book is currently available.');return}
const al=activeForMember(mId);
if(al.length>=MEMBER_BOOK_LIMIT){alert('Borrowing limit reached. Maximum is 3 books.');return}
if(al.some(l=>Number(l.bookId)===bId)){alert('This member has already borrowed this book.');return}
const due=addDays(d,LOAN_PERIOD_DAYS);
transactions.push({id:Date.now(),bookId:bId,memberId:mId,bookTitle:b.title,memberName:m.name,date:d,dueDate:due,type:'Issue'});
refreshAll();
alert('Book issued successfully. Return date: '+due);
}

function returnBook(){
const bId=Number($('transaction-book').value),mId=Number($('transaction-member').value),d=$('transaction-date').value;
const b=books.find(x=>Number(x.id)===bId),m=members.find(x=>Number(x.id)===mId);
if(!b||!m||!d){alert('Please select a book, member and date.');return}
const l=activeForMember(mId).find(x=>Number(x.bookId)===bId);
if(!l){alert('This member has not borrowed the selected book.');return}
const due=getDue(l);
transactions.push({id:Date.now(),bookId:bId,memberId:mId,bookTitle:b.title,memberName:m.name,date:d,dueDate:due,fine:daysBetween(d,due)*LIB_FINE_PER_DAY,type:'Return'});
refreshAll();
alert('Book returned successfully.');
}

function updateDashboard(){
const tot=totalCopies(),iss=getActiveIssues().length,av=Math.max(0,tot-iss);
setText('total-books-count',tot);
setText('total-members-count',members.length);
setText('total-issued-count',iss);
setText('total-available-count',av);
const mx=Math.max(tot,members.length,1);
Object.entries({'chart-total':tot,'chart-available':av,'chart-issued':iss,'chart-members':members.length}).forEach(([id,v])=>{const e=$(id);if(e)e.style.height=Math.max(8,v/mx*100)+'%'});
}

function hideAuthScreens(){['loginScreen','forgotScreen','memberLoginScreen','memberForgotScreen','memberSignUpScreen','memberDashboardScreen'].forEach(i=>$(i)?.classList.add('auth-hidden'))}
function showScreen(id){hideAuthScreens();$(id).classList.remove('auth-hidden')}
function showLogin(){showScreen('loginScreen');setText('loginError','');setValue('loginPassword','')}
function showForgotPassword(){showScreen('forgotScreen');setText('resetError','')}
function showSignUp(){showScreen('memberSignUpScreen');setText('signUpError','')}
function showMemberLogin(){showScreen('memberLoginScreen');setText('memberLoginError','')}
function showMemberForgotPassword(){showScreen('memberForgotScreen');setText('memberResetError','');$('memberResetForm').reset()}
function togglePassword(id,b){const i=$(id);i.type=i.type==='password'?'text':'password';b.innerHTML=i.type==='password'?'<i class="fas fa-eye"></i>':'<i class="fas fa-eye-slash"></i>'}

function login(){
hideAuthScreens();
document.querySelector('header').classList.remove('auth-hidden');
document.querySelector('main').classList.remove('auth-hidden');
document.querySelectorAll('.modal').forEach(m=>m.classList.remove('auth-hidden'));
setText('adminWelcome','Welcome, '+getAdmin().username);
refreshAll();
}

function logout(){
showLogin();
document.querySelector('header').classList.add('auth-hidden');
document.querySelector('main').classList.add('auth-hidden');
document.querySelectorAll('.modal').forEach(m=>m.classList.add('auth-hidden'));
}

function adminResetPassword(e){
e.preventDefault();
const c=$('recoveryCode').value,p=$('newPassword').value,cp=$('confirmPassword').value;
if(c!==RECOVERY_CODE){setText('resetError','Incorrect recovery code.');return}
const pe=pwError(p,cp);
if(pe){setText('resetError',pe);return}
const a=getAdmin();a.password=p;
localStorage.setItem('library_admin',JSON.stringify(a));
alert('Password updated successfully.');
$('resetForm').reset();
showLogin();
}

function memberSignUp(e){
e.preventDefault();
const name=$('signUpName').value.trim(),email=$('signUpEmail').value.trim().toLowerCase(),phone=$('signUpPhone').value.trim(),username=$('signUpUsername').value.trim(),password=$('signUpPassword').value,cp=$('signUpConfirm').value;
const fail=msg=>setText('signUpError',msg);
if(!name||!email||!phone||!username||!password){fail('Please fill all fields.');return}
if(memberAccounts.some(a=>a.username.toLowerCase()===username.toLowerCase())){fail('This username is already taken.');return}
if(memberAccounts.some(a=>a.email.toLowerCase()===email)){fail('This email is already registered.');return}
const pe=pwError(password,cp);
if(pe){fail(pe);return}
const m={id:Date.now(),name,email,phone,joined:new Date().toLocaleDateString()};
members.push(m);
memberAccounts.push({memberId:m.id,name,email,username,password});
addLog('New member registered: '+name);
refreshAll();
$('memberSignUpForm').reset();
alert('Account created successfully. You can now log in.');
showMemberLogin();
}

function memberLogin(e){
e.preventDefault();
const u=$('memberLoginUsername').value.trim(),p=$('memberLoginPassword').value;
const a=memberAccounts.find(x=>x.username.toLowerCase()===u.toLowerCase()&&x.password===p);
if(!a){setText('memberLoginError','Incorrect username or password.');return}
const m=members.find(x=>Number(x.id)===Number(a.memberId));
if(!m){setText('memberLoginError','Member profile not found. Contact the admin.');return}
$('memberLoginForm').reset();
openMemberDashboard(m);
}

function memberResetPassword(e){
e.preventDefault();
const id=$('memberRecoveryIdentity').value.trim().toLowerCase(),code=$('memberRecoveryCode').value.trim(),p=$('memberNewPassword').value,cp=$('memberConfirmPassword').value;
const fail=msg=>setText('memberResetError',msg);
const a=memberAccounts.find(x=>String(x.username||'').toLowerCase()===id||String(x.email||'').toLowerCase()===id);
if(!a){fail('Account not found.');return}
if(code!==RECOVERY_CODE){fail('Incorrect recovery code.');return}
const pe=pwError(p,cp);
if(pe){fail(pe);return}
a.password=p;
saveData();
alert('Member password updated successfully.');
$('memberResetForm').reset();
showMemberLogin();
}

function openMemberDashboard(m){
currentMember=m;
showScreen('memberDashboardScreen');
setText('memberDashboardWelcome',`Welcome, ${m.name}! Manage your library books below.`);
setValue('memberBookSearch','');
const a=memberAccounts.find(x=>Number(x.memberId)===Number(m.id));
setValue('profileName',m.name);
setValue('profileEmail',m.email);
setValue('profilePhone',m.phone);
setValue('profileUsername',a?.username);
refreshMemberDashboard();
}

function memberLogout(){currentMember=null;showMemberLogin()}

function refreshMemberDashboard(){
if(!currentMember)return;
const mine=activeForMember(currentMember.id),today=todayISO();
setText('memberTotalMembersCount',members.length);
setText('memberTotalBooksCount',totalCopies());
setText('memberBorrowedCount',mine.length);
setText('memberReturnedCount',transactions.filter(t=>Number(t.memberId)===Number(currentMember.id)&&t.type==='Return').length);
setText('memberRemainingCount',Math.max(0,MEMBER_BOOK_LIMIT-mine.length));
setText('memberOverdueCount',mine.filter(l=>getDue(l)<today).length);
renderMemberBooks();
renderMemberLoans();
renderMemberHistory();
renderNotifications();
}

function renderMemberBooks(){
if(!currentMember)return;
const t=$('memberAvailableBooks');if(!t)return;
const q=($('memberBookSearch')?.value||'').trim().toLowerCase();
const active=activeForMember(currentMember.id),borrowed=new Set(active.map(l=>Number(l.bookId)));
const list=books.filter(b=>[b.title,b.author,b.isbn].some(v=>String(v||'').toLowerCase().includes(q)));
t.innerHTML='';
if(!list.length){t.innerHTML='<tr><td colspan="6">No books match your search.</td></tr>';return}
list.forEach(b=>{
const a=availCopies(b),tot=totalCopiesOf(b),mine=borrowed.has(Number(b.id)),can=a>0&&!mine&&active.length<MEMBER_BOOK_LIMIT;
const status=mine?'Borrowed by you':a>0?`Available (${a}/${tot})`:'All copies borrowed';
const action=can?`<button class="member-action" onclick="memberBorrowBook(${Number(b.id)})">Borrow</button>`:`<button class="member-action member-disabled" disabled>${mine?'Already borrowed':a<1?'Unavailable':'Limit reached'}</button>`;
const file=b.fileData?`<a href="${b.fileData}" download="${esc(b.fileName||'book-file')}">Download</a>`:'Not uploaded';
const r=document.createElement('tr');
r.innerHTML=`<td>${esc(b.title)}</td><td>${esc(b.author||'')}</td><td>${esc(b.isbn||'')}</td><td>${esc(status)}</td><td>${file}</td><td>${action}</td>`;
t.appendChild(r);
});
}

function renderMemberLoans(){
if(!currentMember)return;
const t=$('memberCurrentLoans');if(!t)return;
const list=activeForMember(currentMember.id),today=todayISO();
t.innerHTML='';
if(!list.length){t.innerHTML='<tr><td colspan="5">You have no currently borrowed books.</td></tr>';return}
list.forEach(l=>{
const due=getDue(l),od=due<today,r=document.createElement('tr');
r.innerHTML=`<td>${esc(l.bookTitle)}</td><td>${esc(l.date)}</td><td>${esc(due)}</td><td class="${od?'member-status-overdue':'member-status-ok'}">${od?'Overdue':'On time'}</td><td><button class="member-action member-return" onclick="memberReturnBook(${Number(l.bookId)})">Return</button></td>`;
t.appendChild(r);
});
}

function renderMemberHistory(){
if(!currentMember)return;
const t=$('memberBorrowHistory');if(!t)return;
const list=transactions.filter(x=>Number(x.memberId)===Number(currentMember.id)).reverse();
t.innerHTML='';
if(!list.length){t.innerHTML='<tr><td colspan="4">You have no borrowing history yet.</td></tr>';return}
list.forEach(x=>{
const r=document.createElement('tr');
r.innerHTML=`<td>${esc(x.bookTitle)}</td><td>${esc(x.date)}</td><td>${esc(x.type)}</td><td>${esc(x.dueDate||'—')}</td>`;
t.appendChild(r);
});
}

function memberBorrowBook(id){
if(!currentMember)return;
const b=books.find(x=>Number(x.id)===Number(id));
if(!b||availCopies(b)<1){alert('No copy of this book is currently available.');return}
const al=activeForMember(currentMember.id);
if(al.length>=MEMBER_BOOK_LIMIT){alert('You have reached the borrowing limit of 3 books.');return}
if(al.some(l=>Number(l.bookId)===Number(id))){alert('You have already borrowed this book.');return}
const today=todayISO(),due=addDays(today,LOAN_PERIOD_DAYS);
transactions.push({id:Date.now(),bookId:b.id,memberId:currentMember.id,bookTitle:b.title,memberName:currentMember.name,date:today,dueDate:due,type:'Issue'});
addLog('Member borrowed book: '+b.title);
refreshAll();
refreshMemberDashboard();
alert('Book borrowed successfully. Return date: '+due);
}

function memberReturnBook(id){
if(!currentMember)return;
const l=activeForMember(currentMember.id).find(x=>Number(x.bookId)===Number(id));
const b=books.find(x=>Number(x.id)===Number(id));
if(!l||!b){alert('This book is not listed in your active loans.');return}
if(!confirm(`Are you sure you want to return "${b.title}"?`))return;
const today=todayISO(),due=getDue(l);
transactions.push({id:Date.now(),bookId:b.id,memberId:currentMember.id,bookTitle:b.title,memberName:currentMember.name,date:today,dueDate:due,fine:daysBetween(today,due)*LIB_FINE_PER_DAY,type:'Return'});
addLog('Member returned book: '+b.title);
refreshAll();
refreshMemberDashboard();
alert('Book returned successfully.');
}

function updateMemberProfile(){
if(!currentMember)return;
const n=$('profileName').value.trim(),em=$('profileEmail').value.trim(),p=$('profilePhone').value.trim(),msg=$('profileMessage');
if(!n||!em||!p){msg.textContent='Please complete all profile fields.';return}
if(members.some(m=>Number(m.id)!==Number(currentMember.id)&&m.email.toLowerCase()===em.toLowerCase())){msg.textContent='This email is already used by another member.';return}
const m=members.find(x=>Number(x.id)===Number(currentMember.id));
if(!m)return;
Object.assign(m,{name:n,email:em,phone:p});
const a=memberAccounts.find(x=>Number(x.memberId)===Number(currentMember.id));
if(a)Object.assign(a,{name:n,email:em});
currentMember=m;
setText('memberDashboardWelcome',`Welcome, ${n}! Manage your library books below.`);
msg.textContent='Profile updated successfully.';
addLog('Member updated profile.');
refreshAll();
}

function changeMemberPassword(){
if(!currentMember)return;
const a=memberAccounts.find(x=>Number(x.memberId)===Number(currentMember.id));
const old=$('profileCurrentPassword').value,np=$('profileNewPassword').value,cp=$('profileConfirmPassword').value,msg=$('profileMessage');
if(!a||a.password!==old){msg.textContent='Current password is incorrect.';return}
if(np.length<8){msg.textContent='New password must be at least 8 characters.';return}
if(np!==cp){msg.textContent='New passwords do not match.';return}
a.password=np;
saveData();
['profileCurrentPassword','profileNewPassword','profileConfirmPassword'].forEach(i=>setValue(i,''));
msg.textContent='Password changed successfully.';
addLog('Member updated password.');
}

function renderActivityLog(){
const t=$('activityLogTable');if(!t)return;
t.innerHTML=libraryActivityLog.length
?libraryActivityLog.map(i=>`<tr><td>${esc(i.time)}</td><td>${esc(i.message)}</td></tr>`).join('')
:'<tr><td colspan="2">No activity recorded yet.</td></tr>';
}

function clearActivityLog(){
if(!confirm('Clear all activity log entries?'))return;
libraryActivityLog=[];
localStorage.setItem('library_activity_log','[]');
renderActivityLog();
}

function renderNotifications(){
const today=todayISO(),items=[];
getActiveIssues().forEach(l=>{
const due=getDue(l),late=daysLate(due);
if(late>0)items.push({k:'danger',t:`OVERDUE: ${l.bookTitle} — ${l.memberName}; ${late} days late.`});
else if(due===today)items.push({k:'danger',t:`DUE TODAY: ${l.bookTitle} — ${l.memberName}.`});
else if(Math.ceil((new Date(due+'T00:00:00')-new Date(today+'T00:00:00'))/MS_DAY)<=3)items.push({k:'',t:`Due soon: ${l.bookTitle} — ${l.memberName}; due ${due}.`});
});
books.forEach(b=>{if(availCopies(b)<=1)items.push({k:'',t:`Low stock: ${b.title} has one or fewer available copies.`})});
const html=(list,empty)=>list.length
?list.map(i=>`<div class="notification-item ${i.k}">${esc(i.t)}</div>`).join('')
:`<div class="notification-item success">${empty}</div>`;
const admin=$('notificationList');
if(admin)admin.innerHTML=html(items,'No alerts. Everything is up to date.');
const mem=$('memberNotificationList');
if(mem&&currentMember)mem.innerHTML=html(items.filter(i=>i.t.includes(currentMember.name)),'You have no current reminders.');
}

function renderAdminAlerts(){
const e=$('adminAlertSummary');if(!e)return;
const od=getActiveIssues().filter(l=>getDue(l)<todayISO()).length;
const ls=books.filter(b=>availCopies(b)<=1).length;
e.innerHTML=`<div class="feature-chip"><strong>${od}</strong> Overdue loans</div><div class="feature-chip"><strong>${ls}</strong> Low-stock books</div><div class="feature-chip"><strong>${members.length}</strong> Registered members</div>`;
}

function renderReports(){
const od=getActiveIssues().filter(l=>getDue(l)<todayISO());
const iss=transactions.filter(t=>t.type==='Issue'),ret=transactions.filter(t=>t.type==='Return');
const returnedFines=ret.reduce((s,t)=>s+(Number(t.fine)||0),0);
const currentFines=od.reduce((s,l)=>s+calcFine(l),0);
setText('reportOverdue',od.length);
setText('reportBorrowings',iss.length);
setText('reportReturns',ret.length);
setText('reportFines',returnedFines+currentFines);
const counts={};
iss.forEach(t=>{const k=t.bookTitle||'Unknown';counts[k]=(counts[k]||0)+1});
const tb=$('mostBorrowedTable');
if(tb)tb.innerHTML=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([n,c])=>`<tr><td>${esc(n)}</td><td>${c}</td></tr>`).join('')||'<tr><td colspan="2">No borrowing records yet.</td></tr>';
}

function downloadTextFile(name,content,type){
const url=URL.createObjectURL(new Blob([content],{type}));
const a=document.createElement('a');
a.href=url;a.download=name;a.click();
URL.revokeObjectURL(url);
}

function exportLibraryReport(){
const counts={};
transactions.filter(t=>t.type==='Issue').forEach(t=>{const k=t.bookTitle||'Unknown';counts[k]=(counts[k]||0)+1});
const rows=[['Book','Times Borrowed'],...Object.entries(counts).sort((a,b)=>b[1]-a[1])];
const csv=rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
downloadTextFile('library-report.csv',csv,'text/csv');
}

function backupLibraryData(){
const data={app:'Library Management System',version:1,createdAt:new Date().toISOString(),books,members,transactions,memberAccounts,admin:getAdmin(),activity:libraryActivityLog};
downloadTextFile('library-backup-'+todayISO()+'.json',JSON.stringify(data,null,2),'application/json');
addLog('Downloaded a full system backup.');
renderActivityLog();
}

function restoreLibraryData(){
const f=$('restoreFile')?.files?.[0];
if(!f){alert('Please choose a backup JSON file first.');return}
const r=new FileReader();
r.onload=()=>{
try{
const d=JSON.parse(r.result);
if(!Array.isArray(d.books)||!Array.isArray(d.members)||!Array.isArray(d.transactions))throw new Error('Invalid backup file.');
if(!confirm('Restore this backup? Current data will be replaced.'))return;
books=d.books;
members=d.members;
transactions=d.transactions;
memberAccounts=Array.isArray(d.memberAccounts)?d.memberAccounts:[];
libraryActivityLog=Array.isArray(d.activity)?d.activity:[];
if(d.admin)localStorage.setItem('library_admin',JSON.stringify(d.admin));
localStorage.setItem('library_activity_log',JSON.stringify(libraryActivityLog));
refreshAll();
alert('Backup restored successfully.');
}catch{
alert('Invalid backup file. Please choose a valid JSON backup.');
}
};
r.readAsText(f);
}
function refreshAllFeaturePanels(){renderNotifications();renderReports();renderActivityLog();renderAdminAlerts()}