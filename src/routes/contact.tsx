import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Clock, Mail, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Support | AMBLAZE" },
      { name: "description", content: "Reach the AMBLAZE customer support team." },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !message.trim()) {
      toast.error("Please fill in your name, a valid email, and your message.");
      return;
    }
    setSubmitted(true);
    setName("");
    setEmail("");
    setSubject("");
    setMessage("");
    toast.success("Your message has been recorded. Our support team will reply shortly.");
  }

  return (
    <main className="mx-auto w-full max-w-[1100px] px-5 py-12 md:py-16">
      <div className="mb-10 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / SUPPORT</p>
        <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Contact Us</h1>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          Questions about charger compatibility, bulk orders, or warranty support? Send us a note.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
        <div className="space-y-4 md:col-span-5">
          <div className="rounded-2xl border border-border bg-white p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Mail className="h-5 w-5 text-[#245FFF] mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[#080D19]">Support Email</h2>
                <p className="text-sm text-muted-foreground">support@amblaze.example (placeholder)</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-[#FF6538] mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[#080D19]">Business Hours</h2>
                <p className="text-sm text-muted-foreground">
                  Monday – Saturday, 10:00 AM – 6:30 PM IST
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MessageSquare className="h-5 w-5 text-[#080D19] mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[#080D19]">Response Time</h2>
                <p className="text-sm text-muted-foreground">
                  We aim to reply to all inquiries within 1 business day.
                </p>
              </div>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-border bg-white p-6 md:col-span-7"
        >
          <h2 className="text-lg font-bold text-[#080D19]">Send an Inquiry</h2>
          {submitted && (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              Thanks for reaching out! Your inquiry has been received.
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="contact-name">Your Name</Label>
            <Input
              id="contact-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-email">Email Address</Label>
            <Input
              id="contact-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-subject">Subject (Optional)</Label>
            <Input
              id="contact-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Order inquiry, compatibility question, etc."
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-message">Message</Label>
            <Textarea
              id="contact-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell us how we can help..."
              rows={4}
            />
          </div>
          <Button
            type="submit"
            className="rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white px-7"
          >
            Send Message
          </Button>
        </form>
      </div>
    </main>
  );
}
