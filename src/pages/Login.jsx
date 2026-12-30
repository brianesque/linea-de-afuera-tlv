import React, { useState, useEffect } from "react";
import { useAuth } from "@/lib/AuthContext";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Volleyball } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/api/supabaseClient";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [nombre, setNombre] = useState("");
  const [pin, setPin] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isFirstRun, setIsFirstRun] = useState(null);

  useEffect(() => {
    supabase
      .from("users")
      .select("id", { count: "exact", head: true })
      .then(({ count }) => setIsFirstRun(count === 0));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nombre.trim() || !pin.trim()) {
      toast.error("Por favor ingresá tu nombre y PIN");
      return;
    }
    setIsLoading(true);
    try {
      if (isFirstRun) {
        const { error } = await supabase
          .from("users")
          .insert({ nombre: nombre.trim(), pin: pin.trim(), es_admin: true });
        if (error) throw error;
        toast.success("Primer administrador creado. Ya podés ingresar.");
        setIsFirstRun(false);
        setIsLoading(false);
        return;
      }
      await login(nombre.trim(), pin.trim());
      navigate("/");
    } catch (err) {
      toast.error(isFirstRun ? "Error al crear el administrador" : "Nombre o PIN incorrectos");
    } finally {
      setIsLoading(false);
    }
  };

  if (isFirstRun === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 to-amber-100">
        <div className="w-8 h-8 border-4 border-orange-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 to-amber-100 p-4">
      <Card className="w-full max-w-sm shadow-xl border-0">
        <CardHeader className="text-center pb-2">
          <div className="flex justify-center mb-3">
            <div className="w-14 h-14 bg-gradient-to-br from-orange-400 to-amber-500 rounded-2xl flex items-center justify-center shadow-lg">
              <Volleyball className="w-8 h-8 text-white" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold text-gray-900">Línea de Afuera</CardTitle>
          <p className="text-gray-500 text-sm">
            {isFirstRun
              ? "Primera vez: creá tu usuario administrador"
              : "Ingresá con tu nombre y PIN"}
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="nombre">Nombre</Label>
              <Input
                id="nombre"
                value={nombre}
                onChange={e => setNombre(e.target.value)}
                placeholder="Tu nombre"
                autoComplete="username"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pin">PIN</Label>
              <Input
                id="pin"
                type="password"
                value={pin}
                onChange={e => setPin(e.target.value)}
                placeholder="••••"
                autoComplete={isFirstRun ? "new-password" : "current-password"}
              />
            </div>
            <Button
              type="submit"
              className="w-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600"
              disabled={isLoading}
            >
              {isLoading
                ? isFirstRun ? "Creando..." : "Ingresando..."
                : isFirstRun ? "Crear administrador" : "Ingresar"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
