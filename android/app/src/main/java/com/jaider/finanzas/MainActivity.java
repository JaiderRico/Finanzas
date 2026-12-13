package com.jaider.finanzas;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FinanzasPlugin.class);
        super.onCreate(savedInstanceState);
        VigiaService.Companion.arrancar(this);
    }
}
