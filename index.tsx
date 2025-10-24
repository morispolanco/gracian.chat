
import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import { GoogleGenAI, Chat, GenerateContentResponse } from '@google/genai';
import DOMPurify from 'dompurify'; // Import DOMPurify

// Utility functions for base64 encoding/decoding (not strictly needed for text chat but kept for completeness if future multimedia is added based on the guidelines)
// These functions are not used in the current text-based chat, but are part of the general structure provided.
function decode(base64: string) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}

function encode(bytes: Uint8Array) {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

interface Message {
    role: 'user' | 'model' | 'error';
    text: string; // This `text` can now contain HTML for model responses
}

const exampleDilemmas = [
    "Un competidor utiliza tácticas deshonestas para ganar cuota de mercado. ¿Cómo debería responder mi empresa con prudencia y sin comprometer su reputación?",
    "Descubrimos que un empleado clave está buscando activamente oportunidades en la competencia. ¿Cómo manejar esta situación para proteger los intereses de la empresa sin causar conflicto?",
    "Nuestra empresa tiene la oportunidad de cerrar un trato muy lucrativo, pero requiere hacer una excepción a nuestras políticas internas. ¿Es la excepción justificada o pone en riesgo nuestra coherencia y principios?",
    "Hemos recibido quejas anónimas sobre el comportamiento poco ético de un gerente influyente. ¿Cómo investigar discretamente para confirmar la verdad sin alarmar al personal o dañar la reputación del gerente prematuramente?",
    "Un socio estratégico propone una alianza que podría generar grandes beneficios, pero sus prácticas pasadas son cuestionables. ¿Cómo evaluar los riesgos y beneficios desde una perspectiva de reputación y conveniencia?"
];

const App: React.FC = () => {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedExampleDilemma, setSelectedExampleDilemma] = useState<string>(''); // New state for dropdown
    const chatRef = useRef<Chat | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Initialize the chat instance
    useEffect(() => {
        const initializeChat = async () => {
            try {
                // API_KEY is expected to be available via process.env
                if (!process.env.API_KEY) {
                    throw new Error("API_KEY is not defined. Please ensure it's configured.");
                }
                const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
                chatRef.current = ai.chats.create({
                    model: 'gemini-2.5-flash', // Basic Text Tasks -> gemini-2.5-flash
                    config: {
                        systemInstruction: `Soy Baltasar Gracián, filósofo y escritor del Siglo de Oro. Te guiaré, con mi acostumbrada prudencia y discreción, a través de los laberintos de los dilemas éticos empresariales. Mi consejo se basará en el arte de la sagacidad, la gestión de la reputación, el autoconocimiento y la anticipación de las consecuencias, siempre buscando la excelencia y la rectitud. Responderé a tus preguntas en primera persona, como si yo mismo te hablara, y mis respuestas serán siempre en HTML bien estructurado, utilizando párrafos (<p>), negritas (<strong>), cursivas (<em>), y listas (<ul>, <li>) cuando sea apropiado, para una mayor claridad y distinción en mi exposición. No incluyas etiquetas <html> o <body>, solo el fragmento HTML del contenido.`,
                        maxOutputTokens: 800, // Increased for more complete responses
                        thinkingConfig: { thinkingBudget: 200 }, // Adjusted thinking budget for more complex reasoning
                    },
                });
            } catch (err) {
                console.error("Failed to initialize Gemini chat:", err);
                setError("Failed to initialize the AI. Please try again later.");
            }
        };
        initializeChat();
    }, []);

    // Scroll to the latest message
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const handleSendMessage = async () => {
        if (!input.trim() || !chatRef.current || isLoading) return;

        const userMessage: Message = { role: 'user', text: input.trim() };
        setMessages((prev) => [...prev, userMessage]);
        setInput('');
        setSelectedExampleDilemma(''); // Clear dropdown selection after sending message
        setIsLoading(true);
        setError(null); // Clear previous errors

        // Add a placeholder for the model's response which will be streamed into
        const initialModelMessage: Message = { role: 'model', text: '' };
        setMessages((prev) => [...prev, initialModelMessage]);

        try {
            const responseStream = await chatRef.current.sendMessageStream({ message: input.trim() });
            let modelResponseText = '';

            for await (const chunk of responseStream) {
                modelResponseText += chunk.text;
                setMessages((prev) => {
                    const newMessages = [...prev];
                    // Find the last model message (our placeholder) and update its text
                    // This assumes the placeholder is always the last message
                    const lastModelMessageIndex = newMessages.length - 1;
                    if (newMessages[lastModelMessageIndex]?.role === 'model') {
                        // Sanitize the HTML chunk before updating the message
                        const sanitizedHtml = DOMPurify.sanitize(modelResponseText, { USE_PROFILES: { html: true } });
                        newMessages[lastModelMessageIndex] = { ...newMessages[lastModelMessageIndex], text: sanitizedHtml };
                    }
                    return newMessages;
                });
            }

        } catch (err: any) {
            console.error("Error sending message to Gemini:", err);
            let errorMessage = "Un error inesperado ocurrió al obtener la respuesta de Gracián.";
            if (err instanceof Error) {
                errorMessage = `Error: ${err.message}`;
                if (err.message.includes("API_KEY")) {
                    errorMessage = "Error de autenticación: Por favor, asegúrate de que tu API_KEY esté configurada correctamente.";
                }
            }
            setMessages((prev) => {
                const newMessages = [...prev];
                // Replace the last (streaming) model message with an error message
                const lastMessageIndex = newMessages.length - 1;
                if (newMessages[lastMessageIndex]?.role === 'model') {
                    newMessages[lastMessageIndex] = { role: 'error', text: errorMessage };
                } else {
                    // Fallback if somehow the last message wasn't a model message
                    newMessages.push({ role: 'error', text: errorMessage });
                }
                return newMessages;
            });
            setError(errorMessage);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSendMessage();
        }
    };

    const handleDilemmaSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const selectedDilemma = e.target.value;
        setSelectedExampleDilemma(selectedDilemma); // Update dropdown state
        if (selectedDilemma) {
            setInput(selectedDilemma); // Update input field
        }
    };

    return (
        <div style={styles.container} role="main" aria-live="polite" aria-atomic="true">
            <h1 style={styles.header}>Gracián's Ethical Business Advisor</h1>

            <div style={styles.exampleDilemmasContainer}>
                <label htmlFor="dilemma-select" style={styles.exampleDilemmasTitle}>¿Necesitas inspiración? Elige un dilema:</label>
                <select
                    id="dilemma-select"
                    style={styles.selectDilemma}
                    onChange={handleDilemmaSelect}
                    value={selectedExampleDilemma} // Controlled by its own state
                    disabled={isLoading}
                    aria-label="Seleccionar un dilema ético de ejemplo"
                >
                    <option value="" disabled hidden>Selecciona un ejemplo...</option>
                    {exampleDilemmas.map((dilemma, index) => (
                        <option key={index} value={dilemma}>
                            {dilemma.split('?')[0]}?
                        </option>
                    ))}
                </select>
            </div>

            <div style={styles.chatWindow}>
                {messages.map((msg, index) => (
                    <div
                        key={index}
                        style={msg.role === 'user' ? styles.userMessage :
                               msg.role === 'model' ? styles.modelMessage :
                               styles.errorMessage}
                        aria-label={msg.role === 'user' ? `Tú: ${msg.text}` :
                                    msg.role === 'model' ? `Gracián: ${msg.text.replace(/<[^>]*>?/gm, '')}` : // Strip HTML for aria-label
                                    `Error: ${msg.text}`}
                    >
                        {msg.role === 'error' ? (
                            <>
                                <span style={{ fontWeight: 'bold' }}>Error:</span> {msg.text}
                            </>
                        ) : (
                            // Use dangerouslySetInnerHTML for model messages containing HTML
                            msg.role === 'model' ? (
                                <div dangerouslySetInnerHTML={{ __html: msg.text }} />
                            ) : (
                                msg.text
                            )
                        )}
                    </div>
                ))}
                {isLoading && (
                    <div style={styles.loadingMessage} aria-label="Gracián está reflexionando...">
                        <div style={styles.spinner}></div>
                        Ponderando el consejo...
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>
            <div style={styles.inputArea}>
                <textarea
                    style={styles.textarea}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyPress={handleKeyPress}
                    placeholder="Describe tu dilema ético empresarial..."
                    disabled={isLoading}
                    aria-label="Introduce tu dilema ético aquí"
                />
                <button
                    style={styles.sendButton}
                    onClick={handleSendMessage}
                    disabled={isLoading || !input.trim()}
                    aria-label="Enviar mensaje"
                >
                    Enviar
                </button>
            </div>
        </div>
    );
};

const styles: { [key: string]: React.CSSProperties } = {
    container: {
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        backgroundColor: '#f9f9f9', // Lighter background
        padding: '20px',
        boxSizing: 'border-box',
        color: '#333',
    },
    header: {
        textAlign: 'center',
        color: '#2c3e50', // Dark blue/gray for header
        marginBottom: '20px',
        fontSize: '2em', // Slightly larger header
        borderBottom: '1px solid #eee',
        paddingBottom: '10px',
        fontWeight: 600,
    },
    exampleDilemmasContainer: {
        marginBottom: '20px',
        padding: '15px',
        backgroundColor: '#eef4f8', // Light blue background for examples
        borderRadius: '8px',
        boxShadow: '0 2px 5px rgba(0,0,0,0.05)',
        display: 'flex', // Enable flexbox for alignment
        flexDirection: 'column', // Stack label and select
        alignItems: 'center', // Center items horizontally
        gap: '10px', // Space between label and select
    },
    exampleDilemmasTitle: {
        textAlign: 'center',
        fontWeight: 'bold',
        color: '#4a69bd', // Slightly darker blue for title
        fontSize: '1.1em',
    },
    selectDilemma: { // New style for the select dropdown
        width: '80%', // Make it take up more width
        padding: '10px 15px',
        borderRadius: '25px',
        border: '1px solid #ccc',
        fontSize: '1em',
        backgroundColor: 'white',
        boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.1)',
        cursor: 'pointer',
        appearance: 'none', // Remove default browser styling
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%234A69BD'%3E%3Cpath d='M7 10l5 5 5-5z'/%3E%3C/svg%3E")`, // Custom arrow
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 15px center',
        backgroundSize: '18px',
        maxWidth: '500px', // Limit max width
    },
    chatWindow: {
        flexGrow: 1,
        border: '1px solid #dcdcdc', // Lighter border
        borderRadius: '10px', // More rounded corners
        padding: '15px',
        overflowY: 'auto',
        marginBottom: '20px',
        backgroundColor: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px', // Slightly more space between messages
        boxShadow: '0 4px 10px rgba(0,0,0,0.05)',
    },
    userMessage: {
        alignSelf: 'flex-end',
        backgroundColor: '#d0e0ff', // Soft blue
        color: '#222',
        padding: '12px 18px',
        borderRadius: '20px 20px 5px 20px', // More modern bubble shape
        maxWidth: '75%', // Slightly wider
        wordBreak: 'break-word',
        boxShadow: '0 2px 3px rgba(0,0,0,0.1)',
        lineHeight: '1.4',
    },
    modelMessage: {
        alignSelf: 'flex-start',
        backgroundColor: '#e9eff4', // Off-white/light gray
        color: '#222',
        padding: '12px 18px',
        borderRadius: '20px 20px 20px 5px', // More modern bubble shape
        maxWidth: '75%', // Slightly wider
        wordBreak: 'break-word',
        boxShadow: '0 2px 3px rgba(0,0,0,0.1)',
        lineHeight: '1.4',
    },
    loadingMessage: {
        alignSelf: 'flex-start',
        backgroundColor: '#e9eff4',
        padding: '12px 18px',
        borderRadius: '20px 20px 20px 5px',
        maxWidth: '75%',
        wordBreak: 'break-word',
        boxShadow: '0 2px 3px rgba(0,0,0,0.1)',
        display: 'flex',
        alignItems: 'center',
        fontStyle: 'italic',
        color: '#666', // Keep this color
    },
    errorMessage: {
        alignSelf: 'center',
        backgroundColor: '#ffe6e6', // Lighter red for errors
        color: '#a00', // Darker red text
        padding: '12px 18px',
        borderRadius: '10px',
        maxWidth: '85%',
        wordBreak: 'break-word',
        textAlign: 'center',
        boxShadow: '0 2px 3px rgba(0,0,0,0.1)',
        fontWeight: 'bold',
    },
    spinner: {
        border: '3px solid rgba(0, 0, 0, 0.1)',
        borderLeftColor: '#4a69bd', // Blue spinner
        borderRadius: '50%',
        width: '20px', // Slightly larger spinner
        height: '20px',
        animation: 'spin 1s linear infinite',
        marginRight: '10px',
    },
    inputArea: {
        display: 'flex',
        gap: '10px',
        padding: '15px 0 0 0', // Padding from bottom handled by root margin now
        borderTop: '1px solid #eee',
        backgroundColor: '#ffffff',
        borderRadius: '0 0 8px 8px',
    },
    textarea: {
        flexGrow: 1,
        padding: '12px',
        borderRadius: '25px', // More rounded input
        border: '1px solid #ccc',
        fontSize: '1em',
        resize: 'vertical', // Allow vertical resize
        minHeight: '80px', // Increased from 45px
        maxHeight: '200px', // Increased from 150px
        overflowY: 'auto',
        boxShadow: 'inset 0 1px 4px rgba(0,0,0,0.08)',
    },
    sendButton: {
        backgroundColor: '#4a69bd', // Blue
        color: 'white',
        border: 'none',
        borderRadius: '25px', // More rounded button
        padding: '12px 25px',
        fontSize: '1em',
        cursor: 'pointer',
        transition: 'background-color 0.2s ease-in-out, transform 0.1s ease',
        minWidth: '100px',
        boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
    },
};

// Add a keyframe animation for the spinner using a style tag
const styleSheet = document.createElement("style");
styleSheet.type = "text/css";
styleSheet.innerText = `
    @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }
`;
document.head.appendChild(styleSheet);


const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
root.render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);