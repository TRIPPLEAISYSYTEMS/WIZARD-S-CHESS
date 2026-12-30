package com.wizardchess.sanctum;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BluetoothChessPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
