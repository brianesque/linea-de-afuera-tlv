import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MessageCircle } from "lucide-react";

export default function TournamentChat({ tournamentId, user }) {
  return (
    <Card className="border border-slate-200 shadow-sm">
      <CardHeader className="bg-slate-50 border-b border-slate-200 py-3">
        <CardTitle className="flex items-center gap-2 text-sm md:text-base">
          <MessageCircle className="w-4 h-4 md:w-5 md:h-5 text-slate-600" />
          Chat del Torneo
        </CardTitle>
      </CardHeader>
      <CardContent className="p-6">
        <div className="flex items-center justify-center h-32 text-slate-400">
          <div className="text-center">
            <MessageCircle className="w-12 h-12 mx-auto mb-2 opacity-50" />
            <p className="text-sm">Chat no disponible en esta versión</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
