// Your own testbench: a module with no ports that drives the design.
// Open this file and press Simulate. $display output appears in the console.
`timescale 1ns/1ps
module and_gate_tb;
    reg a, b;
    wire y;
    and_gate dut (.a(a), .b(b), .y(y));

    initial begin
        a = 0; b = 0; #10;
        a = 0; b = 1; #10;
        a = 1; b = 0; #10;
        a = 1; b = 1; #10;
        if (y !== 1'b1) $display("FAIL: 1 & 1 should be 1");
        else            $display("PASS: and_gate works");
        $finish;
    end
endmodule
