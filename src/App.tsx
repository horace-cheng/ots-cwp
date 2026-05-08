/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, ChangeEvent, useEffect, FormEvent } from 'react';
import { 
  Compass, 
  PenSquare, 
  Heart, 
  Users, 
  User, 
  Globe2, 
  Languages, 
  ChevronRight,
  TrendingUp,
  Clock,
  Sparkles,
  Volume2,
  Upload,
  LogOut,
  LogIn,
  Layout,
  ScanEye,
  X,
  Image as ImageIcon,
  Trash2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { translateText, generateCoverImage } from './services/geminiService';
import { db, auth, signInWithGoogle, logout, signUpWithEmail, loginWithEmail, handleFirestoreError, OperationType } from './lib/firebase';
import { compressImage } from './lib/imageUtils';
import { onAuthStateChanged, User as FirebaseUser, updateProfile } from 'firebase/auth';
import { addDoc, collection, serverTimestamp, query, orderBy, getDocs, where, doc, getDoc, updateDoc, deleteDoc, setDoc, or } from 'firebase/firestore';
type Page = 'explore' | 'write' | 'read' | 'subscriptions' | 'community' | 'profile' | 'manage';

interface Post {
  id: string;
  title: string;
  author: string;
  authorId?: string;
  excerpt: string;
  content?: string;
  translation?: string;
  originalLang: string;
  targetLang: string;
  collaboratorEmails?: string[];
  likes: number;
  tips: number;
  status: 'published' | 'draft';
  audioUrl?: string;
  coverImage?: string;
}

// --- Components ---

const Navbar = ({ activePage, setPage }: { activePage: Page, setPage: (p: Page) => void }) => {
  const navItems = [
    { id: 'explore' as Page, label: '探索', icon: Compass },
    { id: 'write' as Page, label: '創作', icon: PenSquare },
    { id: 'manage' as Page, label: '作品管理', icon: Layout },
    { id: 'subscriptions' as Page, label: '訂閱', icon: Heart },
    { id: 'community' as Page, label: '社群', icon: Users },
    { id: 'profile' as Page, label: '個人', icon: User },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-brand-ink/10 md:relative md:border-b md:border-t-0 p-4 z-50">
      <div className="max-w-5xl mx-auto flex justify-around md:justify-start md:gap-8 items-center">
        <div className="hidden md:flex items-center gap-2 mr-Auto">
          <Globe2 className="w-6 h-6 text-brand-ink" />
          <span className="font-serif text-xl font-bold tracking-tight">LinguaLit</span>
        </div>
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setPage(item.id)}
            className={`flex flex-col md:flex-row items-center gap-1 md:gap-2 transition-colors ${
              activePage === item.id ? 'text-brand-ink font-bold' : 'text-brand-ink/40 hover:text-brand-ink/60'
            }`}
          >
            <item.icon className="w-5 h-5" />
            <span className="text-xs md:text-sm">{item.label}</span>
            {activePage === item.id && (
              <motion.div
                layoutId="nav-underline"
                className="hidden md:block absolute -bottom-[1px] h-[2px] bg-brand-ink w-8"
              />
            )}
          </button>
        ))}
      </div>
    </nav>
  );
};

interface PostCardProps {
  post: Post;
  onClick: () => void;
  key?: string;
}

const PostCard = ({ post, onClick }: PostCardProps) => {
  return (
    <motion.div 
      whileHover={{ y: -2 }}
      onClick={onClick}
      className="bg-white border border-brand-ink/5 p-6 rounded-2xl shadow-sm hover:shadow-md transition-all cursor-pointer group"
    >
      {post.coverImage && (
        <div className="mb-4 -mx-6 -mt-6 h-32 overflow-hidden rounded-t-2xl">
          <img src={post.coverImage} alt={post.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
        </div>
      )}
      <div className="flex justify-between items-start mb-3">
        <span className="text-xs font-medium px-2 py-1 bg-brand-ink/5 rounded-full flex items-center gap-1">
          <Languages className="w-3 h-3" />
          {post.originalLang} {post.targetLang && post.targetLang !== post.originalLang ? `→ ${post.targetLang}` : ''}
        </span>
        <div className="flex items-center gap-3 text-xs text-brand-ink/40">
          <span className="flex items-center gap-1"><TrendingUp className="w-3 h-3" /> {post.likes}</span>
          <span className="flex items-center gap-1">💰 {post.tips}</span>
        </div>
      </div>
      <h3 className="text-xl mb-2 group-hover:text-brand-accent transition-colors">{post.title}</h3>
      <p className="text-brand-ink/60 text-sm line-clamp-3 mb-4 font-serif italic italic-small">
        {post.excerpt}
      </p>
      <div className="flex justify-between items-center mt-auto pt-4 border-t border-brand-ink/5">
        <span className="text-sm font-medium">{post.author}</span>
        <button className="text-brand-ink/40 group-hover:text-brand-ink flex items-center gap-1 text-sm font-medium">
          開始閱讀 <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
};

const Explore = ({ onPostClick }: { onPostClick: (id: string) => void }) => {
  const [langFilter, setLangFilter] = useState('all');
  const [posts, setPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [featuredPost, setFeaturedPost] = useState<Post | null>(null);

  useEffect(() => {
    const fetchPosts = async () => {
      setIsLoading(true);
      setError(null);
      const postPath = 'posts';
      try {
        let q = query(
          collection(db, postPath), 
          where('status', '==', 'published'),
          orderBy('createdAt', 'desc')
        );
        if (langFilter !== 'all') {
          q = query(
            collection(db, postPath), 
            where('status', '==', 'published'),
            where('originalLang', '==', langFilter), 
            orderBy('createdAt', 'desc')
          );
        }
        const querySnapshot = await getDocs(q);
        const fetchedPosts: Post[] = [];
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          fetchedPosts.push({
            id: doc.id,
            title: data.title,
            author: data.authorName,
            excerpt: data.content.substring(0, 150) + (data.content.length > 150 ? '...' : ''),
            originalLang: data.originalLang,
            targetLang: data.targetLang || '中文',
            likes: data.likes || 0,
            tips: data.tips || 0,
            status: data.status || 'published',
            coverImage: data.coverImage,
            audioUrl: data.audioUrl
          });
        });
        setPosts(fetchedPosts);
        if (fetchedPosts.length > 0) {
          setFeaturedPost(fetchedPosts[0]);
        } else {
          setFeaturedPost(null);
        }
      } catch (err: any) {
        console.error(err);
        setError('無法載入作品，請檢查網路或索引設定。');
        try { handleFirestoreError(err, OperationType.LIST, postPath); } catch {}
      } finally {
        setIsLoading(false);
      }
    };

    fetchPosts();
  }, [langFilter]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24 md:pb-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
        <div>
          <h1 className="text-4xl md:text-5xl mb-2">探索文學</h1>
          <p className="text-brand-ink/60 font-serif">遇見另一種語言的美麗與深邃</p>
        </div>
        <div className="flex gap-2 p-1 bg-brand-ink/5 rounded-full overflow-x-auto no-scrollbar">
          {['all', '台語', '客語', '原民語'].map((lang) => (
            <button
              key={lang}
              onClick={() => setLangFilter(lang)}
              className={`px-4 py-1.5 rounded-full text-sm whitespace-nowrap transition-all ${
                langFilter === lang ? 'bg-brand-ink text-white shadow-sm' : 'text-brand-ink/60 hover:text-brand-ink'
              }`}
            >
              {lang === 'all' ? '全部語言' : lang}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div className="md:col-span-2 lg:col-span-3 mb-4">
          <h2 className="text-lg flex items-center gap-2 mb-4">
            <Sparkles className="w-5 h-5 text-brand-accent" /> 今日精選
          </h2>
          {featuredPost ? (
            <div 
              onClick={() => onPostClick(featuredPost.id)}
              className="bg-brand-ink text-brand-cream rounded-3xl p-8 md:p-12 relative overflow-hidden group cursor-pointer shadow-xl min-h-[300px] flex items-center"
            >
               {featuredPost.coverImage && (
                 <div className="absolute top-0 right-0 w-full h-full opacity-30 group-hover:scale-105 transition-transform duration-1000">
                   <img src={featuredPost.coverImage} className="w-full h-full object-cover" alt="" />
                   <div className="absolute inset-0 bg-brand-ink/60" />
                 </div>
               )}
               <div className="relative z-10 max-w-lg">
                  <span className="text-xs font-bold tracking-widest uppercase text-brand-accent mb-4 block">今日首選 · {featuredPost.originalLang} {featuredPost.targetLang && featuredPost.targetLang !== featuredPost.originalLang ? `→ ${featuredPost.targetLang}` : ''}</span>
                  <h2 className="text-3xl md:text-5xl mb-6 leading-tight">{featuredPost.title}</h2>
                  <p className="text-brand-cream/80 font-serif italic mb-8 line-clamp-2 md:line-clamp-3">{featuredPost.excerpt}</p>
                  <button 
                    className="px-8 py-3 bg-brand-cream text-brand-ink rounded-full font-bold hover:scale-105 transition-transform"
                  >
                    開始閱讀
                  </button>
               </div>
               {!featuredPost.coverImage && (
                 <div className="absolute top-0 right-0 w-1/2 h-full bg-linear-to-bl from-brand-accent/20 to-transparent pointer-events-none" />
               )}
            </div>
          ) : (
            <div className="bg-brand-ink text-brand-cream rounded-3xl p-8 md:p-12 relative overflow-hidden group cursor-pointer shadow-xl">
               <div className="relative z-10 max-w-lg">
                  <span className="text-xs font-bold tracking-widest uppercase text-brand-accent mb-4 block">今日首選</span>
                  <h2 className="text-3xl md:text-5xl mb-6 leading-tight font-serif italic">靜待靈感降臨</h2>
                  <p className="text-brand-cream/80 font-serif italic mb-8">「天頂的雨，洗清土地的靈魂...」這是一場關於語言現代詩的實驗之旅。</p>
                  <button 
                    className="px-8 py-3 bg-brand-cream text-brand-ink rounded-full font-bold hover:scale-105 transition-transform"
                  >
                    開始閱讀
                  </button>
               </div>
               <div className="absolute top-0 right-0 w-1/2 h-full bg-linear-to-bl from-brand-accent/20 to-transparent pointer-events-none" />
            </div>
          )}
        </div>

        <div className="md:col-span-2 lg:col-span-3 mt-8">
          <h2 className="text-lg flex items-center gap-2 mb-4">
            <Clock className="w-5 h-5 text-brand-ink/40" /> {langFilter === 'all' ? '最新創作' : `${langFilter}作品`}
          </h2>
          {error ? (
            <div className="bg-red-50 p-8 rounded-2xl border border-red-100 text-center">
              <p className="text-red-600 font-medium mb-2">{error}</p>
              <button onClick={() => window.location.reload()} className="text-sm text-red-500 underline">點此重試</button>
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-64 bg-white border border-brand-ink/5 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : posts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {posts.map((post) => (
                <PostCard key={post.id} post={post} onClick={() => onPostClick(post.id)} />
              ))}
            </div>
          ) : (
            <div className="text-center py-12 bg-white rounded-2xl border border-brand-ink/5">
              <p className="text-brand-ink/40 font-serif italic">尚無相關創作，成為第一個分享的人吧！</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const Writer = ({ editId, onFinished }: { editId?: string | null, onFinished?: () => void }) => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [lang, setLang] = useState('台語');
  const [targetLang, setTargetLang] = useState('中文');
  const [isTranslating, setIsTranslating] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [translation, setTranslation] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(true);

  const [authorName, setAuthorName] = useState(auth.currentUser?.displayName || '匿名作者');
  const [authorId, setAuthorId] = useState(auth.currentUser?.uid || '');
  const [collaboratorEmails, setCollaboratorEmails] = useState<string[]>([]);
  const [newCollabEmail, setNewCollabEmail] = useState('');
  const [pseudonyms, setPseudonyms] = useState<string[]>([]);
  const [isPublished, setIsPublished] = useState(false);
  const [showCollabs, setShowCollabs] = useState(false);

  const isOwner = auth.currentUser?.uid === authorId;

  useEffect(() => {
    const fetchUserPseudonyms = async () => {
      if (!auth.currentUser) return;
      try {
        const userDoc = await getDoc(doc(db, 'users', auth.currentUser.uid));
        if (userDoc.exists()) {
          setPseudonyms(userDoc.data().pseudonyms || []);
        }
      } catch (e) {
        console.error(e);
      }
    };
    fetchUserPseudonyms();
  }, []);

  useEffect(() => {
    if (editId) {
      const fetchPost = async () => {
        const docRef = doc(db, 'posts', editId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          setTitle(data.title || '');
          setContent(data.content || '');
          setLang(data.originalLang || '台語');
          setTargetLang(data.targetLang || '中文');
          setTranslation(data.translation || '');
          setCoverImage(data.coverImage || null);
          setAudioUrl(data.audioUrl || null);
          setAuthorName(data.authorName || (auth.currentUser?.displayName || '匿名作者'));
          setAuthorId(data.authorId || '');
          setCollaboratorEmails(data.collaboratorEmails || []);
          setIsPublished(data.status === 'published');
        }
      };
      fetchPost();
    }
  }, [editId]);

  const handleTranslate = async () => {
    if (!content) return;
    setIsTranslating(true);
    setShowPreview(true); // Auto-show preview when translating
    try {
      const result = await translateText(content, lang, targetLang, 'literary');
      setTranslation(result || '');
    } catch (error) {
      console.error(error);
      alert('翻譯提示：請先設置 Gemini API Key。這是一個開發預覽版，您可以直接在右上角設定您的 API 金鑰。');
    } finally {
      setIsTranslating(false);
    }
  };

  const [isRecording, setIsRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
        setIsRecording(false);
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecording(true);
    } catch (err) {
      alert('無法開啟麥克風，請檢查權限。');
    }
  };

  const stopRecording = () => {
    mediaRecorder?.stop();
    mediaRecorder?.stream.getTracks().forEach(track => track.stop());
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setAudioUrl(url);
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setCoverImage(url);
    }
  };

  const handleGenerateImage = async () => {
    if (!content && !title) {
       alert('請輸入一些內容或標題，讓 AI 了解您的創作風格。');
       return;
    }
    setIsGeneratingImage(true);
    try {
      const result = await generateCoverImage(content || title);
      if (result) {
        setCoverImage(result);
      }
    } catch (error) {
      console.error(error);
      alert('圖片生成失敗，回頭檢查看看專案設定吧！');
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handlePublish = async (status: 'published' | 'draft' = 'published') => {
    if (!auth.currentUser) {
      alert('請先登入後再發布作品。');
      return;
    }
    if (!title || !content) {
      alert('標題與內容不能為空。');
      return;
    }

    setIsPublishing(true);
    const postPath = 'posts';
    try {
      let finalTranslation = translation;
      // Auto-translate if publishing and source !== target and no translation
      if (status === 'published' && lang !== targetLang && !translation) {
        try {
          const result = await translateText(content, lang, targetLang, 'literary');
          finalTranslation = result || '';
        } catch (e) {
          console.error("Auto translation failed", e);
        }
      }

      let finalCoverImage = coverImage;
      if (coverImage && (coverImage.startsWith('data:') || coverImage.startsWith('blob:'))) {
        try {
          finalCoverImage = await compressImage(coverImage, 800, 0.6);
        } catch (e) {
          console.error("Image compression failed", e);
        }
      }

      let finalAudioUrl = audioUrl;
      if (audioUrl && audioUrl.startsWith('blob:')) {
        try {
          const response = await fetch(audioUrl);
          const blob = await response.blob();
          
          if (blob.size > 700000) { // Limit to ~700KB
            throw new Error('音檔太大了（需小於 700KB），請縮短錄音時間或上傳更小的檔案。');
          }

          finalAudioUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        } catch (e: any) {
          setIsPublishing(false);
          alert(e.message || '音檔處理失敗');
          return;
        }
      }

        const postData: any = {
          title,
          content,
          translation: finalTranslation,
          originalLang: lang,
          targetLang: targetLang,
          collaboratorEmails: collaboratorEmails,
          authorId: authorId || auth.currentUser.uid,
          authorName: authorName,
          coverImage: finalCoverImage,
          audioUrl: finalAudioUrl,
          status,
          updatedAt: serverTimestamp()
        };

        if (!editId) {
          postData.likes = 0;
          postData.tips = 0;
          postData.createdAt = serverTimestamp();
        } else {
          // Avoid overwriting these on update if not needed (optional but safer)
          // But my rules allow them if they haven't changed.
        }

      // Rough size estimation (Firestore documents max 1MB)
      const sizeEstimate = JSON.stringify(postData).length;
      if (sizeEstimate > 1000000) {
        throw new Error('作品內容太大了（超過 1MB），請減少內容或使用較小的圖片/音檔。');
      }

      if (editId) {
        await updateDoc(doc(db, postPath, editId), postData);
      } else {
        await addDoc(collection(db, postPath), postData);
      }

      alert(status === 'published' ? '作品發布成功！' : '草稿已儲存');
      
      if (onFinished) {
        onFinished();
      } else {
        // Reset form if no callback
        setTitle('');
        setContent('');
        setTranslation('');
        setCoverImage(null);
        setAudioUrl(null);
      }
    } catch (error) {
      const op = editId ? OperationType.UPDATE : OperationType.CREATE;
      handleFirestoreError(error, op, editId ? `${postPath}/${editId}` : postPath);
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-4 h-full flex flex-col overflow-hidden">
       {coverImage && (
         <div className="relative w-full h-48 mb-6 shrink-0 group">
           <img 
            src={coverImage} 
            alt="Cover" 
            className="w-full h-full object-cover rounded-3xl"
            referrerPolicy="no-referrer"
           />
           <button 
            onClick={() => setCoverImage(null)}
            className="absolute top-4 right-4 p-2 bg-brand-ink/80 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
           >
             <X className="w-4 h-4" />
           </button>
         </div>
       )}
       <div className="flex justify-between items-center mb-6 shrink-0">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold bg-brand-ink text-white px-4 py-1 rounded-lg">撰寫</h1>
            {!coverImage && (
              <div className="flex gap-2">
                <label className="flex items-center gap-2 px-3 py-1 bg-brand-ink/5 hover:bg-brand-ink/10 rounded-lg text-xs font-bold text-brand-ink/40 cursor-pointer transition-all">
                  <ImageIcon className="w-3.5 h-3.5" /> 加入封面
                  <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                </label>
                <button 
                  onClick={handleGenerateImage}
                  disabled={isGeneratingImage}
                  className={`flex items-center gap-2 px-3 py-1 bg-brand-ink/5 hover:bg-brand-ink/10 rounded-lg text-xs font-bold text-brand-ink/40 transition-all ${isGeneratingImage ? 'animate-pulse' : ''}`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-brand-accent" /> AI 封面
                </button>
              </div>
            )}
            <input 
              type="text" 
              placeholder="給作品一個動人的標題..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="text-2xl md:text-3xl font-serif bg-transparent border-none focus:outline-none placeholder:text-brand-ink/10"
            />
          </div>
          <div className="flex gap-4">
            <button 
              onClick={() => handlePublish('draft')}
              disabled={isPublishing}
              className={`px-6 py-2 border border-brand-ink/10 rounded-xl font-bold hover:bg-brand-ink/5 transition-all ${isPublishing ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              儲存草稿
            </button>
            <button 
              onClick={() => handlePublish('published')}
              disabled={isPublishing}
              className={`bg-brand-ink text-white px-6 py-2 rounded-xl font-bold shadow-lg hover:scale-105 active:scale-95 transition-all ${isPublishing ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {isPublishing ? '處理中...' : (editId ? '更新作品' : '發布作品')}
            </button>
          </div>
       </div>

       <div className="flex flex-col md:flex-row md:items-center gap-4 px-6 py-3 bg-white rounded-2xl border border-brand-ink/5 mb-8 shrink-0 shadow-sm">
             <div className="flex items-center gap-4 flex-1">
               <div className="flex flex-col gap-1">
                 <span className="text-[10px] font-bold text-brand-ink/30 uppercase tracking-widest">發布身份</span>
                 <select 
                   value={authorName}
                   onChange={(e) => setAuthorName(e.target.value)}
                   disabled={isPublished}
                   className={`bg-brand-ink/5 px-4 py-2 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-brand-ink/10 cursor-pointer ${isPublished ? 'opacity-50 cursor-not-allowed' : ''}`}
                 >
                   <option value={auth.currentUser?.displayName || '匿名作者'}>{auth.currentUser?.displayName} (原名)</option>
                   {pseudonyms.map(p => (
                     <option key={p} value={p}>{p}</option>
                   ))}
                 </select>
               </div>
               <div className="flex items-center text-brand-ink/20">
                 <ChevronRight className="w-4 h-4" />
               </div>
               <div className="flex flex-col gap-1">
                 <span className="text-[10px] font-bold text-brand-ink/30 uppercase tracking-widest">原始語言</span>
                 <select 
                   value={lang}
                   onChange={(e) => setLang(e.target.value)}
                   className="bg-brand-ink/5 px-4 py-2 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-brand-ink/10 cursor-pointer"
                 >
                   <option>台語</option>
                   <option>客語</option>
                   <option>原民語</option>
                   <option>中文</option>
                   <option>英文</option>
                   <option>日文</option>
                 </select>
               </div>
               <div className="flex items-center text-brand-ink/20">
                 <ChevronRight className="w-4 h-4" />
               </div>
               <div className="flex flex-col gap-1">
                 <span className="text-[10px] font-bold text-brand-ink/30 uppercase tracking-widest">翻譯目標</span>
                 <select 
                   value={targetLang}
                   onChange={(e) => setTargetLang(e.target.value)}
                   className="bg-brand-ink/5 px-4 py-2 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-brand-ink/10 cursor-pointer"
                 >
                   <option>中文</option>
                   <option>英文</option>
                   <option>日文</option>
                   <option>台語</option>
                 </select>
               </div>
             </div>
             <div className="flex items-center gap-3">
                <button 
                  onClick={() => setShowCollabs(!showCollabs)}
                  className={`p-2 rounded-xl transition-all flex items-center gap-2 text-xs font-bold ${showCollabs ? 'bg-brand-accent text-white' : 'bg-brand-ink/5 text-brand-ink/60 hover:bg-brand-ink/10'}`}
                  title="協作者"
                >
                  <Users className="w-4 h-4" />
                  {collaboratorEmails.length > 0 && <span>{collaboratorEmails.length}</span>}
                </button>
                {audioUrl ? (
                  <div className="flex items-center gap-2 bg-brand-accent/10 p-2 rounded-xl border border-brand-accent/20">
                    <Volume2 className="w-4 h-4 text-brand-accent" />
                    <span className="text-xs font-bold text-brand-accent">音檔已就緒</span>
                    <button onClick={() => setAudioUrl(null)} className="p-1 text-brand-ink/40 hover:text-red-500 transition-colors" title="移除音檔">
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => window.open(audioUrl)} className="text-xs px-2 py-1 bg-brand-accent/10 text-brand-accent rounded-lg hover:bg-brand-accent/20 transition-all font-bold" title="試聽">試聽</button>
                  </div>
                ) : (
                  <>
                    <button 
                      onClick={isRecording ? stopRecording : startRecording}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                        isRecording 
                        ? 'bg-red-500 text-white animate-pulse' 
                        : 'bg-brand-ink/5 hover:bg-brand-ink/10 text-brand-ink/60'
                      }`}
                    >
                      <div className={`w-2 h-2 rounded-full ${isRecording ? 'bg-white' : 'bg-red-500 anim-blink'}`} />
                      {isRecording ? '停止錄製' : '錄音'}
                    </button>
                    <label className="flex items-center gap-2 px-4 py-2 bg-brand-ink/5 hover:bg-brand-ink/10 rounded-xl text-xs font-bold text-brand-ink/60 cursor-pointer transition-all">
                      <Upload className="w-4 h-4" /> 上傳
                      <input type="file" accept="audio/*" className="hidden" onChange={handleFileUpload} />
                    </label>
                  </>
                )}
             </div>
          </div>
          
          {showCollabs && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              className="mb-8 p-6 bg-white rounded-2xl border border-brand-ink/5 shadow-inner overflow-hidden"
            >
               <div className="flex justify-between items-center mb-4">
                 <h3 className="text-sm font-bold flex items-center gap-2"><Users className="w-4 h-4" /> 協作管理</h3>
                 <button onClick={() => setShowCollabs(false)}><X className="w-4 h-4 text-brand-ink/20" /></button>
               </div>
               
               {isOwner ? (
                 <div className="space-y-4">
                   <div className="flex gap-2">
                      <input 
                       type="email" 
                       value={newCollabEmail}
                       onChange={(e) => setNewCollabEmail(e.target.value)}
                       placeholder="輸入協作者 Email..."
                       className="flex-1 bg-brand-ink/5 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-brand-accent/20"
                      />
                      <button 
                       onClick={() => {
                         if (!newCollabEmail.trim()) return;
                         if (collaboratorEmails.includes(newCollabEmail.trim())) return;
                         setCollaboratorEmails([...collaboratorEmails, newCollabEmail.trim()]);
                         setNewCollabEmail('');
                       }}
                       className="bg-brand-ink text-white px-4 py-2 rounded-xl text-sm font-bold"
                      >
                        邀請
                      </button>
                   </div>
                   <div className="flex flex-wrap gap-2">
                     <div className="px-3 py-1 bg-brand-accent/10 border border-brand-accent/20 text-brand-accent rounded-full text-[10px] font-bold">
                       擁有者 ({auth.currentUser?.email})
                     </div>
                     {collaboratorEmails.map(email => (
                       <div key={email} className="px-3 py-1 bg-brand-ink/5 border border-brand-ink/10 text-brand-ink/60 rounded-full text-[10px] font-bold flex items-center gap-2 group">
                         {email}
                         <button 
                           onClick={() => setCollaboratorEmails(collaboratorEmails.filter(e => e !== email))}
                           className="text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                         >
                           <X className="w-3 h-3" />
                         </button>
                       </div>
                     ))}
                   </div>
                 </div>
               ) : (
                 <div>
                   <p className="text-xs text-brand-ink/40 mb-2 italic">您正以協作者身份參與此創作</p>
                   <div className="flex flex-wrap gap-2">
                     <div className="px-3 py-1 bg-brand-accent/10 border border-brand-accent/20 text-brand-accent rounded-full text-[10px] font-bold">
                       您 (協作者)
                     </div>
                     {collaboratorEmails.filter(e => e !== auth.currentUser?.email).map(email => (
                       <div key={email} className="px-3 py-1 bg-brand-ink/5 border border-brand-ink/10 text-brand-ink/60 rounded-full text-[10px] font-bold">
                         {email}
                       </div>
                     ))}
                   </div>
                 </div>
               )}
            </motion.div>
          )}

       <div className="flex-1 min-h-0 bg-white rounded-3xl border border-brand-ink/5 overflow-hidden shadow-xl shadow-brand-ink/[0.02]">
          <div className={`grid h-full transition-all duration-500 ${showPreview ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
             <div className="flex flex-col border-r border-brand-ink/5">
                <div className="flex justify-between items-center px-8 py-4 border-b border-brand-ink/[0.03] shrink-0">
                  <h3 className="text-[10px] font-bold tracking-[0.2em] text-brand-ink/30 uppercase flex items-center gap-2">
                    <PenSquare className="w-3 h-3" /> 正文編輯
                  </h3>
                  <div className="flex items-center gap-2">
                    <div className="hidden md:flex bg-brand-ink/5 p-1 rounded-lg gap-1 mr-2">
                      <button 
                        onClick={() => setShowPreview(false)}
                        className={`p-1 rounded-md transition-all ${!showPreview ? 'bg-white shadow-sm text-brand-ink font-bold' : 'text-brand-ink/30 hover:text-brand-ink/50'}`}
                        title="單欄編輯"
                      >
                        <PenSquare className="w-3.5 h-3.5" />
                      </button>
                      <button 
                        onClick={() => setShowPreview(true)}
                        className={`p-1 rounded-md transition-all ${showPreview ? 'bg-white shadow-sm text-brand-ink font-bold' : 'text-brand-ink/30 hover:text-brand-ink/50'}`}
                        title="雙欄預覽"
                      >
                        <Layout className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button className="p-1.5 hover:bg-brand-ink/5 rounded-lg text-brand-ink/40 transition-colors" title="續寫建議"><Sparkles className="w-4 h-4" /></button>
                    <button 
                      onClick={handleTranslate}
                      disabled={isTranslating}
                      className={`p-1.5 hover:bg-brand-ink/5 rounded-lg text-brand-ink/40 transition-colors ${isTranslating ? 'animate-pulse text-brand-accent' : ''}`} 
                      title="同步翻譯"
                    >
                      <Languages className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 p-8 overflow-y-auto custom-scrollbar">
                  <textarea 
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="在此輸入母語創作內容..."
                    className="w-full h-full bg-transparent border-none focus:outline-none font-serif text-xl md:text-2xl leading-relaxed resize-none placeholder:text-brand-ink/5"
                  />
                </div>
             </div>

             <AnimatePresence mode="wait">
                {showPreview && (
                  <motion.div 
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    className="flex flex-col bg-brand-ink/[0.01]"
                  >
                    <div className="flex justify-between items-center px-8 py-4 border-b border-brand-ink/[0.03] shrink-0">
                      <h3 className="text-[10px] font-bold tracking-[0.2em] text-brand-ink/30 uppercase flex items-center gap-2">
                        <ScanEye className="w-3 h-3" /> 同步預覽 ({targetLang})
                      </h3>
                      <button 
                        onClick={() => setShowPreview(false)}
                        className="text-brand-ink/20 hover:text-brand-ink/40 transition-colors"
                        title="關閉預覽"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex-1 p-8 overflow-y-auto custom-scrollbar">
                      {isTranslating ? (
                        <div className="space-y-4 animate-pulse">
                          <div className="h-4 bg-brand-ink/5 rounded w-3/4" />
                          <div className="h-4 bg-brand-ink/5 rounded w-full" />
                          <div className="h-4 bg-brand-ink/5 rounded w-5/6" />
                        </div>
                      ) : translation ? (
                        <div className="markdown-body text-brand-ink/70 italic font-serif text-lg leading-relaxed">
                          {translation.split('\n').map((p, i) => <p key={i} className="mb-4">{p}</p>)}
                        </div>
                      ) : (
                        <div className="h-full flex flex-col items-center justify-center text-center p-12">
                          <Languages className="w-12 h-12 text-brand-ink/5 mb-4" />
                          <p className="text-brand-ink/20 font-serif text-sm italic italic">點擊左側翻譯圖示<br/>或輸入內容開始同步翻譯</p>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
             </AnimatePresence>
          </div>
       </div>
    </div>
  );
};

const Reader = ({ postId, onBack }: { postId: string | null, onBack: () => void }) => {
  const [viewMode, setViewMode] = useState<'dual' | 'original' | 'translated'>('dual');
  const [style, setStyle] = useState<'literary' | 'plain' | 'literal'>('literary');
  const [isTipping, setIsTipping] = useState(false);
  const [post, setPost] = useState<Post | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!postId) return;
    
    const fetchPost = async () => {
      setIsLoading(true);
      const postPath = 'posts';
      try {
        const docRef = doc(db, postPath, postId);
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists()) {
          const data = docSnap.data();
          setPost({
            id: docSnap.id,
            title: data.title,
            author: data.authorName,
            excerpt: '',
            content: data.content,
            translation: data.translation,
            originalLang: data.originalLang,
            targetLang: data.targetLang || '中文',
            likes: data.likes || 0,
            tips: data.tips || 0,
            audioUrl: data.audioUrl,
            coverImage: data.coverImage
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `${postPath}/${postId}`);
      } finally {
        setIsLoading(false);
      }
    };

    fetchPost();
  }, [postId]);

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-32 text-center">
        <div className="animate-spin text-brand-accent mb-4 mx-auto w-8 h-8 border-4 border-t-transparent border-brand-accent rounded-full" />
        <p className="text-brand-ink/40 font-serif italic">載入文學世界中...</p>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-32 text-center">
        <p className="text-brand-ink/40 font-serif italic mb-8">找不到該作品</p>
        <button onClick={onBack} className="text-brand-accent font-bold">返回探索</button>
      </div>
    );
  }

  const handleLike = async () => {
    if (!post || !auth.currentUser) return;
    try {
      const postRef = doc(db, 'posts', post.id);
      await updateDoc(postRef, {
        likes: (post.likes || 0) + 1,
        updatedAt: serverTimestamp()
      });
      setPost({ ...post, likes: (post.likes || 0) + 1 });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const handleTip = async (amount: number) => {
    if (!post || !auth.currentUser) return;
    try {
      const postRef = doc(db, 'posts', post.id);
      await updateDoc(postRef, {
        tips: (post.tips || 0) + amount,
        updatedAt: serverTimestamp()
      });
      setPost({ ...post, tips: (post.tips || 0) + amount });
      setIsTipping(false);
      alert(`感謝您的贊助！您成功贊助了 ${amount} 元。`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const paragraphs = post.content?.split('\n') || [];
  const transParagraphs = post.translation?.split('\n') || [];

  return (
    <div className="max-w-4xl mx-auto px-4 py-12 pb-32">
      {post.coverImage && (
        <div className="w-full h-64 md:h-96 mb-12 rounded-3xl overflow-hidden shadow-2xl">
          <img src={post.coverImage} className="w-full h-full object-cover" referrerPolicy="no-referrer" alt="Cover" />
        </div>
      )}
      
      <button 
        onClick={onBack}
        className="mb-8 text-brand-ink/40 hover:text-brand-ink flex items-center gap-2 text-sm font-medium transition-colors"
      >
        <ChevronRight className="w-4 h-4 rotate-180" /> 返回探索
      </button>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12 pb-8 border-b border-brand-ink/10">
        <div className="flex-1">
          <h1 className="text-4xl md:text-5xl mb-4 leading-tight">{post.title}</h1>
          <div className="flex flex-wrap items-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-bold">{post.author}</span>
              <span className="text-brand-ink/40">{post.originalLang} 創作 {post.targetLang && post.targetLang !== post.originalLang ? `· 翻譯至 ${post.targetLang}` : ''}</span>
            </div>
            {post.audioUrl && (
              <div className="flex items-center gap-2 bg-brand-accent/5 px-3 py-1.5 rounded-full border border-brand-accent/10">
                <Volume2 className="w-4 h-4 text-brand-accent" />
                <audio src={post.audioUrl} controls className="h-6 w-32 md:w-48 appearance-none bg-transparent" />
              </div>
            )}
            <button className="text-brand-accent font-bold hover:underline">訂閱創作者</button>
          </div>
        </div>
        
        <div className="flex flex-wrap gap-3">
          <div className="flex bg-brand-ink/5 p-1 rounded-lg">
            {(['dual', 'original', 'translated'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                  viewMode === mode ? 'bg-white shadow-sm' : 'text-brand-ink/40'
                }`}
              >
                {mode === 'dual' ? '對照' : mode === 'original' ? '原文' : '翻譯'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={`grid gap-12 ${viewMode === 'dual' ? 'md:grid-cols-2' : 'grid-cols-1 max-w-2xl mx-auto'}`}>
        <div className={`space-y-8 ${viewMode === 'translated' ? 'hidden' : ''}`}>
          {viewMode === 'dual' && <h3 className="text-xs font-bold tracking-widest text-brand-ink/30 uppercase mb-8">{post.originalLang}原文</h3>}
          {paragraphs.map((para, i) => (
            <p key={i} className="markdown-body font-serif text-xl leading-relaxed whitespace-pre-wrap">
              {para}
            </p>
          ))}
        </div>

        <div className={`space-y-8 ${viewMode === 'original' ? 'hidden' : ''}`}>
          {viewMode === 'dual' && <h3 className="text-xs font-bold tracking-widest text-brand-ink/30 uppercase mb-8">中文翻譯</h3>}
          {transParagraphs.map((para, i) => (
            <p key={i} className="markdown-body text-brand-ink/70 italic font-serif text-lg leading-relaxed whitespace-pre-wrap">
              {para}
            </p>
          ))}
        </div>
      </div>

      <div className="mt-24 pt-12 border-t border-brand-ink/10 flex flex-col items-center gap-8">
        <div className="text-center">
          <p className="text-brand-ink/40 font-serif mb-4">覺得這篇作品寫得好嗎？</p>
          <div className="flex gap-4">
            <button 
              onClick={() => setIsTipping(true)}
              className="px-8 py-3 bg-brand-ink text-white rounded-full font-bold shadow-lg hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
            >
              💰 贊助創作者
            </button>
            <button 
              onClick={handleLike}
              className="px-8 py-3 border border-brand-ink/10 rounded-full font-bold hover:bg-white transition-all flex items-center gap-2"
            >
              ❤️ 收藏 <span className="text-xs opacity-40">({post.likes})</span>
            </button>
          </div>
        </div>

        <div className="w-full max-w-2xl bg-white border border-brand-ink/5 rounded-3xl p-8 mt-12">
          <h3 className="text-xl mb-6">留言與社群</h3>
          <div className="space-y-6 mb-8">
             <div className="flex gap-4">
               <div className="w-10 h-10 rounded-full bg-brand-accent/20 flex-shrink-0" />
               <div className="flex-1">
                 <div className="flex items-center gap-2 mb-1">
                   <span className="font-bold text-sm">讀者 A</span>
                   <span className="text-xs text-brand-ink/40">2小時前</span>
                 </div>
                 <p className="text-sm font-serif">這段翻譯處理得很優美，特別是「家己的故事」這句，非常有台語文學的厚度。</p>
                 <button className="text-xs text-brand-accent font-bold mt-2 hover:underline flex items-center gap-1">
                   <PenSquare className="w-3 h-3" /> 建議修正翻譯
                 </button>
               </div>
             </div>
          </div>
          <div className="relative">
            <textarea 
              placeholder="分享你的想法..."
              className="w-full bg-brand-ink/5 rounded-2xl p-4 focus:outline-none focus:ring-2 focus:ring-brand-ink/10 font-serif min-h-[100px]"
            />
            <button className="absolute bottom-4 right-4 bg-brand-ink text-white px-4 py-2 rounded-xl text-sm font-bold">
              發布留言
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isTipping && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTipping(false)}
              className="absolute inset-0 bg-brand-ink/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-brand-cream w-full max-w-md rounded-3xl p-8 shadow-2xl relative z-60"
            >
              <h2 className="text-2xl mb-2">贊助作者</h2>
              <p className="text-brand-ink/60 font-serif text-sm mb-6">你的支持是創作者持續產出的最大動力。</p>
              
              <div className="grid grid-cols-3 gap-3 mb-8">
                {[5, 10, 50].map((amount) => (
                  <button 
                    key={amount} 
                    onClick={() => handleTip(amount)}
                    className="border border-brand-ink/10 py-4 rounded-2xl hover:bg-brand-ink hover:text-white transition-all font-bold"
                  >
                    ${amount}
                  </button>
                ))}
              </div>

              <div className="space-y-4">
                 <button className="w-full py-4 bg-brand-ink text-white rounded-2xl font-bold shadow-lg">立即付款</button>
                 <button 
                  onClick={() => setIsTipping(false)}
                  className="w-full py-4 text-brand-ink/40 font-bold"
                 >
                   下次再說
                 </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

// --- ManageWorks Component ---

const ManageWorks = ({ onEditPost, onReadPost }: { onEditPost: (id: string) => void, onReadPost: (id: string) => void }) => {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'published' | 'draft'>('all');
  const user = auth.currentUser;

  const fetchPosts = async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Fetch both authored and collaborated posts
      const authoredQuery = query(
        collection(db, 'posts'),
        where('authorId', '==', user.uid)
      );
      
      const collabsQuery = query(
        collection(db, 'posts'),
        where('collaboratorEmails', 'array-contains', user.email)
      );

      const [authoredSnap, collabsSnap] = await Promise.all([
        getDocs(authoredQuery),
        getDocs(collabsQuery)
      ]);

      const authored = authoredSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Post));
      const collaborated = collabsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Post));
      
      // Combine and deduplicate
      const combined = [...authored];
      collaborated.forEach(cp => {
        if (!combined.some(p => p.id === cp.id)) combined.push(cp);
      });

      // Sort in memory to avoid index requirements
      combined.sort((a, b) => {
        const getTimestamp = (p: any) => p.updatedAt?.seconds || p.createdAt?.seconds || 0;
        return getTimestamp(b) - getTimestamp(a);
      });

      setPosts(combined);
    } catch (e: any) {
      handleFirestoreError(e, OperationType.GET, 'posts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, [user]);

  const handleDelete = async (id: string) => {
    if (!window.confirm('確定要刪除這個作品嗎？此操作無法復原。')) return;
    try {
      await deleteDoc(doc(db, 'posts', id));
      setPosts(posts.filter(p => p.id !== id));
      alert('作品已刪除');
    } catch (e: any) {
      handleFirestoreError(e, OperationType.DELETE, `posts/${id}`);
    }
  };

  const filteredPosts = posts.filter(p => {
    if (filter === 'all') return true;
    return p.status === filter;
  });

  const stats = {
    total: posts.length,
    published: posts.filter(p => p.status === 'published').length,
    likes: posts.reduce((acc, p) => acc + (p.likes || 0), 0),
    tips: posts.reduce((acc, p) => acc + (p.tips || 0), 0)
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-12">
        <div>
          <h1 className="text-4xl font-serif italic mb-2">作品管理中心</h1>
          <p className="text-brand-ink/40">追蹤、編輯並優化您的文學足跡</p>
        </div>
        <div className="flex gap-2">
          {['all', 'published', 'draft'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f as any)}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                filter === f 
                  ? 'bg-brand-ink text-white' 
                  : 'bg-brand-ink/5 text-brand-ink/40 hover:bg-brand-ink/10'
              }`}
            >
              {f === 'all' ? '全部' : f === 'published' ? '已發布' : '草稿'}
            </button>
          ))}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-12">
        {[
          { label: '作品總數', value: stats.total, icon: Layout, color: 'text-blue-500' },
          { label: '已發布', value: stats.published, icon: Globe2, color: 'text-green-500' },
          { label: '收獲喜歡', value: stats.likes, icon: Heart, color: 'text-red-500' },
          { label: '贊助收入', value: `$${stats.tips}`, icon: Sparkles, color: 'text-amber-500' }
        ].map((stat, idx) => (
          <div key={idx} className="bg-white p-6 rounded-3xl border border-brand-ink/5 shadow-sm">
            <stat.icon className={`w-5 h-5 ${stat.color} mb-3`} />
            <div className="text-2xl font-bold mb-1">{stat.value}</div>
            <div className="text-xs font-bold text-brand-ink/40 uppercase tracking-wider">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Main List */}
      <div className="bg-white rounded-[2rem] border border-brand-ink/5 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-brand-ink/5">
                <th className="px-8 py-5 text-xs font-bold text-brand-ink/40 uppercase tracking-wider">作品名稱</th>
                <th className="px-8 py-5 text-xs font-bold text-brand-ink/40 uppercase tracking-wider">狀態</th>
                <th className="px-8 py-5 text-xs font-bold text-brand-ink/40 uppercase tracking-wider">語言</th>
                <th className="px-8 py-5 text-xs font-bold text-brand-ink/40 uppercase tracking-wider">統計</th>
                <th className="px-8 py-5 text-xs font-bold text-brand-ink/40 uppercase tracking-wider text-right">管理操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-ink/5">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-24 text-center">
                    <div className="inline-block w-8 h-8 border-4 border-brand-ink/10 border-t-brand-ink rounded-full animate-spin" />
                  </td>
                </tr>
              ) : filteredPosts.length > 0 ? (
                filteredPosts.map(post => (
                  <tr key={post.id} className="group hover:bg-brand-ink/[0.02] transition-colors">
                    <td className="px-8 py-6">
                      <div className="font-bold mb-1 group-hover:text-brand-accent transition-colors">{post.title}</div>
                      <div className="text-[10px] text-brand-ink/40 flex items-center gap-1 italic">
                        {post.authorId === user?.uid ? '原創作者' : `協作者 · 作者: ${post.author}`}
                      </div>
                    </td>
                    <td className="px-8 py-6">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase ${
                        post.status === 'published' 
                          ? 'bg-green-50 text-green-600' 
                          : 'bg-gray-100 text-gray-500'
                      }`}>
                        {post.status === 'published' ? '已發布' : '草稿中'}
                      </span>
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex items-center gap-2 text-xs font-serif">
                        <span className="text-brand-ink/40">{post.originalLang}</span>
                        <ChevronRight className="w-3 h-3 text-brand-ink/20" />
                        <span className="text-brand-ink">{post.targetLang}</span>
                      </div>
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex items-center gap-4 text-xs font-bold">
                        <div className="flex items-center gap-1 text-red-500/60">
                          <Heart className="w-3 h-3" /> {post.likes || 0}
                        </div>
                        <div className="flex items-center gap-1 text-amber-500/60">
                          <Sparkles className="w-3 h-3" /> {post.tips || 0}
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-6 text-right">
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={() => onEditPost(post.id)}
                          className="p-2.5 bg-brand-ink/5 hover:bg-brand-ink hover:text-white rounded-xl transition-all"
                          title="編輯作品"
                        >
                          <PenSquare className="w-4 h-4" />
                        </button>
                        {post.status === 'published' && (
                          <button 
                            onClick={() => onReadPost(post.id)}
                            className="p-2.5 bg-brand-ink/5 hover:bg-brand-ink hover:text-white rounded-xl transition-all"
                            title="查看預覽"
                          >
                            <ScanEye className="w-4 h-4" />
                          </button>
                        )}
                        <button 
                          onClick={() => handleDelete(post.id)}
                          className="p-2.5 bg-red-50 text-red-500 hover:bg-red-500 hover:text-white rounded-xl transition-all"
                          title="永久刪除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-24 text-center">
                    <div className="max-w-xs mx-auto">
                      <Layout className="w-12 h-12 text-brand-ink/10 mx-auto mb-4" />
                      <p className="text-brand-ink/40 italic">尚未有符合條件的作品</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const Profile = ({ user, onEditPost, onReadPost }: { user: FirebaseUser | null, onEditPost: (id: string) => void, onReadPost: (id: string) => void }) => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pseudonyms, setPseudonyms] = useState<string[]>([]);
  const [newPseudonym, setNewPseudonym] = useState('');
  const [isSavingPseudonym, setIsSavingPseudonym] = useState(false);

  const fetchProfile = async () => {
    if (!user) return;
    try {
      const userDoc = await getDoc(doc(db, 'users', user.uid));
      if (userDoc.exists()) {
        setPseudonyms(userDoc.data().pseudonyms || []);
      }
    } catch (e) {
      console.error("Error fetching profile:", e);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, [user]);

  const handleAddPseudonym = async () => {
    if (!user || !newPseudonym.trim()) return;
    if (pseudonyms.includes(newPseudonym.trim())) {
      alert('此筆名已存在');
      return;
    }
    if (pseudonyms.length >= 10) {
      alert('最多只能設定 10 個筆名');
      return;
    }
    
    setIsSavingPseudonym(true);
    try {
      const userRef = doc(db, 'users', user.uid);
      const updatedPseudonyms = [...pseudonyms, newPseudonym.trim()];
      
      const userDoc = await getDoc(userRef);
      if (userDoc.exists()) {
        await updateDoc(userRef, { 
          pseudonyms: updatedPseudonyms,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(userRef, {
          displayName: user.displayName,
          email: user.email,
          pseudonyms: updatedPseudonyms,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      
      setPseudonyms(updatedPseudonyms);
      setNewPseudonym('');
    } catch (e) {
      console.error(e);
      alert('儲存失敗');
    } finally {
      setIsSavingPseudonym(false);
    }
  };

  const handleRemovePseudonym = async (p: string) => {
    if (!user) return;
    if (!window.confirm(`確定要移除筆名「${p}」嗎？`)) return;
    
    setIsSavingPseudonym(true);
    try {
      const userRef = doc(db, 'users', user.uid);
      const updatedPseudonyms = pseudonyms.filter(name => name !== p);
      await updateDoc(userRef, { 
        pseudonyms: updatedPseudonyms,
        updatedAt: serverTimestamp()
      });
      setPseudonyms(updatedPseudonyms);
    } catch (e) {
      console.error(e);
      alert('移除失敗');
    } finally {
      setIsSavingPseudonym(false);
    }
  };

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (isSignUp) {
        const userCredential = await signUpWithEmail(email, password);
        await updateProfile(userCredential.user, { displayName });
      } else {
        await loginWithEmail(email, password);
      }
    } catch (err: any) {
      if (err.code === 'auth/email-already-in-use') setError('此信箱已被使用');
      else if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') setError('帳號或密碼錯誤');
      else setError('認證失敗，請檢查網路或稍後再試');
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-24">
        <div className="text-center mb-12">
          <h1 className="text-3xl mb-4 font-serif italic">歡迎來到 LinguaLit</h1>
          <p className="text-brand-ink/60">串連母語深情與文學之美</p>
        </div>

        <div className="bg-white p-8 rounded-3xl border border-brand-ink/5 shadow-xl shadow-brand-ink/5">
          <form onSubmit={handleAuth} className="space-y-4 mb-8">
            {isSignUp && (
              <div>
                <label className="block text-xs font-bold mb-2 text-brand-ink/40 uppercase">筆名 / 姓名</label>
                <input 
                  type="text" 
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full bg-brand-ink/5 border-none rounded-xl px-4 py-3 focus:ring-2 focus:ring-brand-accent/20"
                  placeholder="顯示名稱"
                  required={isSignUp}
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-bold mb-2 text-brand-ink/40 uppercase">電子信箱</label>
              <input 
                type="email" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-brand-ink/5 border-none rounded-xl px-4 py-3 focus:ring-2 focus:ring-brand-accent/20"
                placeholder="email@example.com"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-2 text-brand-ink/40 uppercase">密碼</label>
              <input 
                type="password" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-brand-ink/5 border-none rounded-xl px-4 py-3 focus:ring-2 focus:ring-brand-accent/20"
                placeholder="******"
                required
              />
            </div>

            {error && <p className="text-red-500 text-xs font-bold">{error}</p>}

            <button 
              type="submit"
              disabled={loading}
              className="w-full py-4 bg-brand-ink text-white rounded-xl font-bold hover:bg-brand-ink/90 transition-all disabled:opacity-50"
            >
              {loading ? '處理中...' : (isSignUp ? '註冊帳號' : '立即登入')}
            </button>
          </form>

          <div className="relative mb-8 text-center">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-brand-ink/5"></div></div>
            <span className="relative px-4 bg-white text-xs font-bold text-brand-ink/20">或</span>
          </div>

          <button 
            type="button"
            onClick={signInWithGoogle}
            className="w-full py-4 bg-white border border-brand-ink/10 text-brand-ink rounded-xl font-bold flex items-center justify-center gap-3 hover:bg-brand-ink/5 transition-all"
          >
            <LogIn className="w-5 h-5" /> 使用 Google 登入
          </button>

          <div className="mt-8 text-center">
            <button 
              type="button"
              onClick={() => setIsSignUp(!isSignUp)}
              className="text-xs font-bold text-brand-ink/40 hover:text-brand-accent transition-colors"
            >
              {isSignUp ? '已有帳號？返回登入' : '還沒有帳號？立即註冊'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <div className="flex flex-col md:flex-row items-center gap-8 mb-12 p-8 bg-white rounded-3xl border border-brand-ink/5">
        <div className="w-32 h-32 rounded-full border-4 border-brand-accent/20 bg-brand-ink/5 flex items-center justify-center overflow-hidden">
          {user.photoURL ? (
            <img src={user.photoURL} alt={user.displayName || ''} className="w-full h-full object-cover" />
          ) : (
            <User className="w-12 h-12 text-brand-ink/20" />
          )}
        </div>
        <div className="text-center md:text-left flex-1">
          <h2 className="text-3xl mb-2">{user.displayName || '匿名作家'}</h2>
          <p className="text-brand-ink/40 font-serif mb-6">{user.email}</p>
          <button 
            onClick={logout}
            className="px-6 py-2 border border-red-200 text-red-500 rounded-full text-sm font-bold flex items-center gap-2 hover:bg-red-50 transition-colors mx-auto md:mx-0"
          >
            <LogOut className="w-4 h-4" /> 登出帳號
          </button>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-8">
        <div className="bg-white p-8 rounded-3xl border border-brand-ink/5">
          <h3 className="text-xl mb-6 italic flex items-center gap-2">
            <Heart className="w-5 h-5 text-brand-ink/40" /> 筆名管理
          </h3>
          <div className="space-y-4">
            <div className="flex gap-2">
              <input 
                type="text" 
                value={newPseudonym}
                onChange={(e) => setNewPseudonym(e.target.value)}
                placeholder="新增筆名..."
                className="flex-1 bg-brand-ink/5 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-brand-accent/20"
              />
              <button 
                onClick={handleAddPseudonym}
                disabled={isSavingPseudonym || !newPseudonym.trim()}
                className="bg-brand-ink text-white px-4 py-2 rounded-xl text-sm font-bold disabled:opacity-50"
              >
                新增
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="px-3 py-1 bg-brand-accent/10 border border-brand-accent/20 text-brand-accent rounded-full text-xs font-bold flex items-center gap-2">
                {user.displayName} (原名)
              </div>
              {pseudonyms.map(p => (
                <div key={p} className="px-3 py-1 bg-brand-ink/5 border border-brand-ink/10 text-brand-ink/60 rounded-full text-xs font-bold flex items-center gap-2 group">
                  {p}
                  <button 
                    onClick={() => handleRemovePseudonym(p)}
                    className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-brand-ink/30 italic">發布時可選擇使用的筆名。作品發布後筆名將固定。</p>
          </div>
        </div>
        <div className="bg-white p-8 rounded-3xl border border-brand-ink/5">
          <h3 className="text-xl mb-6 italic flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-ink/40" /> 已追蹤創作者
          </h3>
          <p className="text-brand-ink/30 text-sm italic py-12 text-center">尚未訂閱任何創作者</p>
        </div>
      </div>
    </div>
  );
};

const Placeholder = ({ title }: { title: string }) => (
  <div className="max-w-5xl mx-auto px-4 py-32 text-center">
    <h1 className="text-3xl mb-4 italic">{title}</h1>
    <p className="text-brand-ink/40 font-serif">開發中，敬請期待...</p>
  </div>
);

// --- Main App ---

export default function App() {
  const [page, setPage] = useState<Page>('explore');
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
         // Create user profile if it doesn't exist
         try {
           const userRef = doc(db, 'users', currentUser.uid);
           const userSnap = await getDoc(userRef);
           if (!userSnap.exists()) {
             await setDoc(userRef, {
               displayName: currentUser.displayName || '匿名讀者',
               email: currentUser.email,
               createdAt: serverTimestamp(),
               updatedAt: serverTimestamp(),
               pseudonyms: [],
               subscribedCreators: []
             });
           }
         } catch (e) {
           console.error("Error ensuring user profile:", e);
         }
      }
    });
    return () => unsubscribe();
  }, []);

  const handleReadPost = (id: string) => {
    setSelectedPostId(id);
    setPage('read');
  };

  const handleEditPost = (id: string) => {
    setEditingPostId(id);
    setPage('write');
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-brand-cream">
      <Navbar activePage={page} setPage={setPage} />
      
      <main className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={page}
            className="h-full"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {page === 'explore' && <div className="h-full overflow-y-auto custom-scrollbar"><Explore onPostClick={handleReadPost} /></div>}
            {page === 'write' && (user ? <Writer editId={editingPostId} onFinished={() => { setEditingPostId(null); setPage('manage'); }} /> : <div className="h-full overflow-y-auto custom-scrollbar"><Profile user={user} onEditPost={handleEditPost} onReadPost={handleReadPost} /></div>)}
            {page === 'manage' && (user ? <div className="h-full overflow-y-auto custom-scrollbar"><ManageWorks onEditPost={handleEditPost} onReadPost={handleReadPost} /></div> : <div className="h-full overflow-y-auto custom-scrollbar"><Profile user={user} onEditPost={handleEditPost} onReadPost={handleReadPost} /></div>)}
            {page === 'read' && <div className="h-full overflow-y-auto custom-scrollbar"><Reader postId={selectedPostId} onBack={() => setPage('explore')} /></div>}
            {page === 'subscriptions' && (user ? <div className="h-full overflow-y-auto custom-scrollbar"><Placeholder title="我的訂閱" /></div> : <div className="h-full overflow-y-auto custom-scrollbar"><Profile user={user} onEditPost={handleEditPost} onReadPost={handleReadPost} /></div>)}
            {page === 'community' && <div className="h-full overflow-y-auto custom-scrollbar"><Placeholder title="語言社群" /></div>}
            {page === 'profile' && <div className="h-full overflow-y-auto custom-scrollbar"><Profile user={user} onEditPost={handleEditPost} onReadPost={handleReadPost} /></div>}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
