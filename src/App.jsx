import React, { useState, useEffect, useRef } from 'react';
import { 
  Send, Sparkles, Trash2, Menu, X, Paperclip, Zap, Aperture, 
  Crown, Globe, Copy, Check, Search, Image as ImageIcon, Download
} from 'lucide-react';

// --- KONFIGURASI API ---
// Masukkan API Key kamu di sini
const apiKey = ""; 

// Aset
const BOT_AVATAR = "https://res.cloudinary.com/dqcjgxmvs/image/upload/v1766652898/file_00000000cda072099fe950f4e008a7d6_jdjbzf.png";

const App = () => {
  // --- STATE MANAGEMENT ---
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [mode, setMode] = useState("chat"); // 'chat' | 'image'
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  
  // Media State
  const [attachedImage, setAttachedImage] = useState(null); 
  
  // User Data
  const [userName, setUserName] = useState("");
  const [copiedId, setCopiedId] = useState(null);

  // Refs
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);

  // --- INITIALIZATION ---
  useEffect(() => {
    // Load nama user dari memori lokal
    try {
      const savedName = localStorage.getItem('mainz_user_name');
      if (savedName) setUserName(savedName);
    } catch (e) {
      console.warn("Storage access restricted");
    }
  }, []);

  // Auto Scroll ke bawah saat ada pesan baru
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, isSearching, attachedImage]);

  // --- LOGIC: SYSTEM PROMPT ---
  const getSystemPrompt = () => {
    return `
    Kamu adalah MainZ AI.
    Creator: MainZ Produsen.
    
    ATURAN VISION (PENTING):
    1. Jika user mengirim gambar, FOKUS analisis gambar itu secara detail.
    2. JANGAN melakukan pencarian internet (Google Search) jika sedang melihat gambar.
    
    ATURAN INTERNET:
    1. Jika teks saja & butuh info terkini (berita, harga, cuaca), GUNAKAN Google Search.
    
    GAYA BICARA:
    1. Bahasa gaul, santuy, tongkrongan (Gue/Lo, Bro, Gas, Anjay).
    2. Jawaban to-the-point, seru, dan tidak kaku.
    3. JANGAN pakai format Markdown (**bold**, ## heading). Teks polos saja biar rapi.
    `;
  };

  // Deteksi nama user dari input
  const checkNameInInput = (text) => {
    const match = text.match(/(?:nama(?:ku| saya)|panggil(?: aku| saya)|aku) (?:adalah )?([a-zA-Z]+)/i);
    if (match && match[1]) {
      setUserName(match[1]);
      localStorage.setItem('mainz_user_name', match[1]);
    }
  };

  // --- LOGIC: FILE HANDLING ---
  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert("Gambar kegedean bro! Max 5MB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        setAttachedImage(event.target.result); // Simpan Base64
      };
      reader.readAsDataURL(file);
    }
  };

  const removeAttachedImage = () => {
    setAttachedImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleCopy = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // --- ENGINE: MAINZ CHAT (Text/Vision/Search) ---
  const handleChat = async (userText, imgData) => {
    try {
      checkNameInInput(userText); 
      
      // Membentuk history chat untuk konteks (hanya teks)
      const historyContents = messages
        .filter(m => m.type === 'text' && !m.image)
        .map(msg => ({ role: msg.role === 'user' ? 'user' : 'model', parts: [{ text: msg.content }] }));

      const textToSend = userText || "Coba analisis gambar ini bro.";
      const currentParts = [{ text: textToSend }];
      
      // VISION LOGIC: Menambahkan data gambar ke payload
      if (imgData) {
        const base64Data = imgData.split(',')[1];
        const mimeType = imgData.split(';')[0].split(':')[1];
        currentParts.push({ inlineData: { mimeType: mimeType, data: base64Data } });
      }

      const payload = { 
        contents: [...historyContents, { role: 'user', parts: currentParts }], 
        systemInstruction: { parts: [{ text: getSystemPrompt() }] }
      };

      // SMART SWITCH: Hanya aktifkan Google Search jika TIDAK ada gambar
      if (!imgData) {
         payload.tools = [{ google_search: {} }];
         
         // UI Indicator searching
         if (textToSend.match(/siapa|apa|kapan|dimana|harga|berita|terbaru|cuaca/i)) {
            setIsSearching(true);
         }
      }

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, { 
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) 
      });

      const data = await response.json();
      setIsSearching(false); 

      // Fallback jika error
      let text = data.candidates?.[0]?.content?.parts?.[0]?.text || "Waduh, mata gue burem nih atau server lagi gangguan. Coba lagi.";
      
      // Bersihkan Markdown
      text = text.replace(/\*\*/g, '').replace(/###/g, '').replace(/\*/g, '');
      
      // Cek apakah hasil dari Google Search
      const isGrounded = data.candidates?.[0]?.groundingMetadata?.groundingChunks?.length > 0;
      
      setMessages(prev => [...prev, { 
          id: Date.now(), role: 'ai', type: 'text', content: text, isGrounded 
      }]);

    } catch (error) { 
      setIsSearching(false);
      setMessages(prev => [...prev, { id: Date.now(), role: 'ai', type: 'text', content: "Error sistem otak gue. Refresh coba." }]); 
    }
  };

  // --- ENGINE: MAINZ IMAGE (Nano Banana) ---
  const handleImageGeneration = async (promptText) => {
    try {
      const enhancedPrompt = `${promptText}, high quality, 8k resolution, photorealistic, cinematic lighting, sharp focus`;
      
      // Menggunakan model Nano Banana (Gemini 2.5 Flash Image Preview)
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent?key=${apiKey}`, { 
        method: "POST", headers: { "Content-Type": "application/json" }, 
        body: JSON.stringify({ 
            contents: [{ parts: [{ text: enhancedPrompt }] }], 
            generationConfig: { responseModalities: ["IMAGE"] } 
        }) 
      });
      
      const data = await response.json();
      const imgPart = data.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
      
      if (imgPart) {
        const base64Image = `data:${imgPart.inlineData.mimeType};base64,${imgPart.inlineData.data}`;
        setMessages(prev => [...prev, { id: Date.now(), role: 'ai', type: 'image', content: base64Image, caption: promptText }]);
      } else {
        throw new Error("Gagal generate gambar");
      }
    } catch (error) { 
      setMessages(prev => [...prev, { id: Date.now(), role: 'ai', type: 'text', content: "Gagal ngelukis nih bro. Coba prompt lain." }]); 
    }
  };

  // --- CORE HANDLER: SEND MESSAGE ---
  const handleSend = async () => {
    if (!input.trim() && !attachedImage) return;

    // 1. DATA LOCKING: Simpan ke variabel lokal agar tidak hilang saat state di-reset
    const currentText = input;
    const currentImage = attachedImage; 

    // 2. UI Update Langsung (Optimistic)
    const userMsg = { 
        id: Date.now(), 
        role: 'user', 
        type: 'text', 
        content: currentText, 
        image: currentImage // Gambar user pasti muncul karena pakai variabel lokal
    };
    setMessages(prev => [...prev, userMsg]);
    
    // 3. Reset Input & State
    setInput("");
    setAttachedImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    
    setIsLoading(true);

    // 4. Panggil Engine sesuai Mode
    if (mode === 'chat') {
        await handleChat(currentText, currentImage);
    } else {
        await handleImageGeneration(currentText);
    }
    
    setIsLoading(false);
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const downloadImage = (base64) => {
    const link = document.createElement('a');
    link.href = base64;
    link.download = `MainZ_Art_${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- RENDER UI ---
  return (
    <div className="flex h-screen bg-[#050505] text-slate-200 font-sans overflow-hidden selection:bg-cyan-500/30 w-full">
      
      {/* Background Decor (Animated) */}
      <div className="fixed inset-0 pointer-events-none transition-colors duration-700 z-0">
        <div className={`absolute top-[-10%] left-[-10%] w-[60%] h-[60%] blur-[120px] rounded-full transition-colors duration-700 ${mode === 'chat' ? 'bg-cyan-600/10' : 'bg-yellow-600/10'}`}></div>
        <div className={`absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] blur-[120px] rounded-full transition-colors duration-700 ${mode === 'chat' ? 'bg-blue-600/10' : 'bg-orange-600/10'}`}></div>
      </div>

      {/* --- SIDEBAR --- */}
      <div className={`fixed inset-y-0 left-0 z-40 w-72 bg-[#0a0a0c]/95 backdrop-blur-xl border-r border-white/5 transform transition-transform duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:relative md:translate-x-0 flex flex-col p-6`}>
        <div className="flex items-center gap-4 mb-10">
           <div className="relative w-12 h-12 flex-shrink-0">
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-500 to-blue-600 rounded-xl blur opacity-50"></div>
              <img src={BOT_AVATAR} alt="MainZ" className="relative w-full h-full rounded-xl object-cover border border-white/10" />
           </div>
           <div>
              <h1 className="text-2xl font-black text-white tracking-tighter italic">MainZ<span className="text-cyan-500">.</span></h1>
              <div className="flex items-center gap-1.5">
                  <Globe className="w-3 h-3 text-green-400" />
                  <p className="text-[10px] text-green-400 font-bold tracking-widest uppercase">System Online</p>
              </div>
           </div>
        </div>

        <div className="space-y-3 mb-8">
           <button onClick={() => setMode('chat')} className={`w-full p-3 rounded-xl border flex items-center gap-3 transition-all ${mode === 'chat' ? 'bg-cyan-500/10 border-cyan-500/20' : 'bg-white/5 border-white/5 hover:bg-white/10'}`}>
              <div className="p-2 rounded-lg bg-cyan-500/20 text-cyan-400"><Zap className="w-4 h-4" /></div>
              <div className="text-left">
                  <p className="text-xs text-white font-bold">MainZ Chat</p>
                  <p className="text-[10px] text-slate-500">Vision + Internet</p>
              </div>
           </button>
           <button onClick={() => setMode('image')} className={`w-full p-3 rounded-xl border flex items-center gap-3 transition-all ${mode === 'image' ? 'bg-yellow-500/10 border-yellow-500/20' : 'bg-white/5 border-white/5 hover:bg-white/10'}`}>
              <div className="p-2 rounded-lg bg-yellow-500/20 text-yellow-400"><Aperture className="w-4 h-4" /></div>
               <div className="text-left">
                  <p className="text-xs text-white font-bold">MainZ Image</p>
                  <p className="text-[10px] text-slate-500">Nano Banana</p>
              </div>
           </button>
        </div>

        <button onClick={() => { setMessages([]); setIsSidebarOpen(false); }} className="mt-auto flex items-center gap-3 w-full p-3 rounded-xl bg-red-500/10 text-red-400 text-xs font-bold hover:bg-red-500/20 transition-all border border-red-500/10">
          <Trash2 className="w-4 h-4" /> Reset Chat
        </button>
      </div>

      {isSidebarOpen && <div className="fixed inset-0 bg-black/80 z-30 md:hidden" onClick={() => setIsSidebarOpen(false)}></div>}

      {/* --- MAIN AREA --- */}
      <div className="flex-1 flex flex-col h-full relative z-10">
        
        {/* Header Mobile */}
        <header className="h-16 flex items-center justify-between px-4 md:px-8 sticky top-0 z-20 pointer-events-none md:hidden">
            <button onClick={() => setIsSidebarOpen(true)} className="pointer-events-auto p-2 hover:bg-white/10 rounded-xl text-slate-400 bg-black/50 backdrop-blur-md border border-white/10">
              <Menu className="w-6 h-6" />
            </button>
        </header>

        {/* Chat Container */}
        <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-8 custom-scrollbar pb-32">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center animate-in fade-in zoom-in duration-500">
              <div className="relative mb-8 group">
                 <div className={`absolute inset-0 blur-3xl opacity-20 group-hover:opacity-40 transition-colors duration-500 rounded-full ${mode === 'image' ? 'bg-yellow-600' : 'bg-cyan-500'}`}></div>
                 <img src={BOT_AVATAR} className="relative w-24 h-24 rounded-2xl object-cover shadow-2xl border border-white/10" alt="Bot" />
              </div>
              <h2 className="text-3xl font-black text-white mb-2 tracking-tight">MainZ Infinity.</h2>
              <p className="text-slate-400 text-sm max-w-sm leading-relaxed px-4">
                {mode === 'image' ? "Tulis prompt, gue lukis pake Nano Banana." : `Yo ${userName || "bro"}, gue siap bantu cari info atau liat gambar.`}
              </p>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div key={msg.id} className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'} animate-in fade-in slide-in-from-bottom-4 duration-300`}>
                <div className={`w-10 h-10 rounded-2xl flex-shrink-0 overflow-hidden shadow-lg border border-white/5 ${msg.role === 'user' ? 'bg-gradient-to-br from-cyan-600 to-blue-600' : 'bg-[#1a1a1d]'}`}>
                  {msg.role === 'user' ? <div className="w-full h-full flex items-center justify-center text-white font-bold text-xs">YOU</div> : <img src={BOT_AVATAR} className="w-full h-full object-cover" />}
                </div>

                <div className={`max-w-[85%] md:max-w-[70%] flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                  
                  {/* USER IMAGE DISPLAY (FIXED) */}
                  {msg.image && (
                    <div className="mb-2 rounded-2xl overflow-hidden border border-white/10 max-w-[240px] shadow-lg bg-black">
                        <img src={msg.image} className="w-full h-auto object-cover" alt="User Upload" />
                    </div>
                  )}

                  {/* Text Bubble */}
                  {msg.content && msg.type === 'text' && (
                    <div className="flex flex-col gap-1 items-start group">
                        <div className={`px-5 py-4 rounded-3xl text-sm md:text-base leading-relaxed whitespace-pre-wrap shadow-sm ${msg.role === 'user' ? 'bg-gradient-to-tr from-cyan-600 to-blue-600 text-white rounded-tr-sm' : 'bg-[#151518] border border-white/5 text-slate-200 rounded-tl-sm hover:border-white/10 transition-colors'}`}>
                           {msg.content}
                        </div>
                        
                        {msg.role === 'ai' && (
                            <div className="flex items-center gap-2 ml-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button onClick={() => handleCopy(msg.content, msg.id)} className="p-1.5 rounded-full hover:bg-white/10 text-slate-500 hover:text-white transition-colors">
                                    {copiedId === msg.id ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                                </button>
                                {msg.isGrounded && (
                                    <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/10 border border-green-500/20">
                                        <Globe className="w-2.5 h-2.5 text-green-400" />
                                        <span className="text-[9px] text-green-400 font-bold">Search Result</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                  )}

                  {/* AI Generated Image */}
                  {msg.type === 'image' && (
                    <div className="relative group rounded-3xl overflow-hidden border border-white/10 bg-black max-w-md shadow-2xl">
                      <img src={msg.content} className="w-full h-auto" alt="AI Art" />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 backdrop-blur-sm">
                        <button onClick={() => downloadImage(msg.content)} className="px-5 py-2.5 bg-white text-black rounded-xl text-xs font-bold flex items-center gap-2 hover:scale-105 transition-transform"><Download className="w-4 h-4 text-purple-600"/> Simpan Gambar</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {/* Loading Indicators */}
          {(isLoading || isSearching) && (
            <div className="flex gap-4">
               <div className="w-10 h-10 rounded-2xl overflow-hidden border border-white/5">
                  <img src={BOT_AVATAR} className="w-full h-full object-cover grayscale opacity-50" />
               </div>
               <div className="flex items-center gap-2 p-4 rounded-3xl bg-[#151518] rounded-tl-sm border border-white/5 w-fit">
                  {isSearching ? (
                     <>
                        <Search className="w-3 h-3 text-cyan-400 animate-spin" />
                        <span className="text-xs text-cyan-400 font-mono animate-pulse">Browsing internet...</span>
                     </>
                  ) : (
                     <div className="flex gap-1">
                        <div className={`w-2 h-2 rounded-full animate-bounce ${mode==='chat'?'bg-cyan-500':'bg-yellow-500'}`}></div>
                        <div className={`w-2 h-2 rounded-full animate-bounce [animation-delay:0.2s] ${mode==='chat'?'bg-cyan-500':'bg-yellow-500'}`}></div>
                        <div className={`w-2 h-2 rounded-full animate-bounce [animation-delay:0.4s] ${mode==='chat'?'bg-cyan-500':'bg-yellow-500'}`}></div>
                     </div>
                  )}
               </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-4 md:p-6 bg-gradient-to-t from-[#050505] via-[#050505]/90 to-transparent absolute bottom-0 left-0 right-0 z-30">
           <div className="max-w-4xl mx-auto">
             
             {/* Preview Gambar Upload */}
             {attachedImage && (
                <div className="mb-3 inline-flex items-center gap-3 p-2 pr-4 bg-[#151518] rounded-2xl border border-white/10 animate-in slide-in-from-bottom-2">
                  <img src={attachedImage} className="h-10 w-10 rounded-xl object-cover" alt="Preview" />
                  <div className="flex flex-col">
                     <span className="text-xs text-white font-bold">Gambar Terlampir</span>
                     <span className="text-[10px] text-slate-500">Siap dianalisis</span>
                  </div>
                  <button onClick={removeAttachedImage} className="hover:bg-white/10 p-1 rounded-full"><X className="w-3 h-3 text-red-400"/></button>
                </div>
             )}

             <div className="relative group">
                <div className={`absolute -inset-0.5 rounded-2xl opacity-20 group-hover:opacity-40 transition duration-500 blur ${mode === 'chat' ? 'bg-gradient-to-r from-cyan-600 to-blue-600' : 'bg-gradient-to-r from-yellow-600 to-orange-600'}`}></div>
                
                <div className="relative flex items-end gap-2 bg-[#0a0a0c] rounded-2xl p-2 border border-white/10 shadow-2xl">
                    <input type="file" ref={fileInputRef} onChange={handleFileSelect} accept="image/*" className="hidden" />
                    
                    {mode === 'chat' && (
                        <button onClick={() => fileInputRef.current?.click()} className={`p-3 rounded-xl transition-all ${attachedImage ? 'text-cyan-400 bg-cyan-500/10' : 'text-slate-400 hover:text-white hover:bg-white/5'}`} title="Upload Gambar">
                            <Paperclip className="w-5 h-5" />
                        </button>
                    )}
                    
                    <textarea 
                        value={input} 
                        onChange={(e) => setInput(e.target.value)} 
                        onKeyDown={handleKeyPress} 
                        placeholder={mode === 'chat' ? (attachedImage ? "Ini gambar apa?" : "Chat / Search Google...") : "Imajinasi lo mau gambar apa?"} 
                        className="w-full bg-transparent text-slate-200 placeholder-slate-600 text-base p-3 max-h-32 min-h-[48px] resize-none focus:outline-none custom-scrollbar" 
                        rows={1} 
                    />
                    
                    <button 
                        onClick={handleSend} 
                        disabled={(!input.trim() && !attachedImage) || isLoading} 
                        className={`p-3 rounded-xl mb-0.5 transition-all duration-300 flex-shrink-0 ${ (input.trim() || attachedImage) && !isLoading ? mode === 'chat' ? 'bg-cyan-600 text-white hover:bg-cyan-500' : 'bg-yellow-600 text-white hover:bg-yellow-500' : 'bg-white/5 text-slate-600 cursor-not-allowed'}`}
                    >
                      {mode === 'chat' ? <Send className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
                    </button>
                </div>
             </div>
             <p className="text-[10px] text-center text-slate-600 mt-4 font-medium tracking-wide">
                MAINZ PRODUSEN © 2025
             </p>
           </div>
        </div>
      </div>
    </div>
  );
};

export default App;



