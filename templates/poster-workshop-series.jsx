<Frame name="Workshop series poster" w={1056} h={1632} flex="col" bg="#F7F1DF">
  <Frame name="Classes and booking ⇄" flex="col" w="fill" h="fill">
    <Frame name="Print studio" flex="col" w="fill" h="fill" p={56} gap={34} justify="center">
      <Text name="Series" w="fill" font="Space Grotesk" weight={700} size={136} lineHeight="98%" color="#182C97">Block print workshops</Text>
      <Rectangle name="Linocut photo?" w="fill" h="fill" roundedTR={320} roundedBL={320} fills={[linearGradient([['#FFCA8B', 0], ['#FE8851', 0.55], ['#D9482D', 1]], { transform: [[0.8, 0.6, 0], [-0.6, 0.8, 0.3]] })]} />
    </Frame>
    <Frame name="Course" flex="col" w="fill" h="hug" p={56} gap={28} bg="#182C97" justify="center">
      <Text name="Hours" w="fill" font="Inter" weight={700} size={32} letterSpacing="8%" color="#FFCA8B">SATURDAYS · 2–5 PM</Text>
      <Frame name="First class" flex="row" w="fill" h="hug" items="center" gap={48}>
        <Text name="First date" font="Inter" fontFeatures={{ tnum: true }} weight={700} size={40} color="#F7F1DF">MAR 06</Text>
        <Text name="Design" w="fill" font="Space Grotesk" weight={700} size={52} color="#F7F1DF">Draw a pattern</Text>
      </Frame>
      <Frame name="Second class" flex="row" w="fill" h="hug" items="center" gap={48}>
        <Text name="Second date" font="Inter" fontFeatures={{ tnum: true }} weight={700} size={40} color="#F7F1DF">MAR 13</Text>
        <Text name="Carving" w="fill" font="Space Grotesk" weight={700} size={52} color="#F7F1DF">Carve your block</Text>
      </Frame>
      <Frame name="Third class" flex="row" w="fill" h="hug" items="center" gap={48}>
        <Text name="Third date" font="Inter" fontFeatures={{ tnum: true }} weight={700} size={40} color="#F7F1DF">MAR 20</Text>
        <Text name="Printing" w="fill" font="Space Grotesk" weight={700} size={52} color="#F7F1DF">Print a tote bag</Text>
      </Frame>
      <Rectangle name="Rule?" w="fill" h={3} bg="#FFCA8B" />
      <Frame name="Booking" flex="col" w="fill" h="hug" gap={6}>
        <Text name="Studio" w="fill" font="Inter" weight={600} size={32} color="#F7F1DF">East Ink Studio · 42 Indigo St, Troy</Text>
        <Text name="Fee" w="fill" font="Inter" size={32} color="#F7F1DF">$90 for all three classes, materials included</Text>
        <Text name="Registration" w="fill" font="Inter" weight={700} size={32} color="#FFCA8B">Book at eastink.example/print</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
